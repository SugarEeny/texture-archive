import { logger } from '../logger';
import type { PrismaClient } from '../prismaClient';
import type { CollectedEnvelope } from './collectedSchema';
import { ensureInboxPlatform } from './ensureInboxPlatform';
import { parseAcquiredAtInput } from '../priceRecordAcquiredAt';

/**
 * 投函された採録（`collectedEnvelopeSchema` で検証済みの封筒）を CollectedMetadata へ1行として保存する。
 *
 * 1商品（platform × externalId）につき1行しか持たず、再投函は上書きする。履歴を残さないのは
 * 欲しいのが常に「今の商品ページの姿」だからで、過去の姿は誰も参照しない。
 *
 * 裏を返すと**潰した姿は戻せない**ので、上書きしてよいかは `canOverwrite` で選別する。
 *
 * ## 姿と買った事実で規則が違う（同じ行の別の列グループ）
 * 上の選別が効くのは**商品ページの姿**（payload / url / missing / collectedAt / サムネイル）だけ。
 * `purchase` は**無条件で後勝ち**に書く。購入日は過去の日付で、履歴を全ページ取り込めば
 * 古い購入が後から届くのが正常なので、鮮度判定を当てると初回の一括取り込みが丸ごと捨てられる。
 * したがって `kept`（姿は据え置き）でも購入だけは書く。
 *
 * ## 金額を作品へは書かない
 * ここは採録の受け皿で、**作品の価格記録（PriceRecord）は作らない**。作品に支出を足すのは
 * 人が追加/編集ページで取り込んだときだけ（`attachContent` がポインタを張る）。拡張の投函が
 * 作品を書き換えられると、画面に出していない金額が勝手に増える。
 */

/** missing 列が「採録成功」を表す文字列。列の既定値・絞り込み条件と同じ表現に揃える */
const EMPTY_MISSING = '[]';

export type SaveCollectedOutcome =
  /** 新規に記録した */
  | 'created'
  /** 既存行を上書きした */
  | 'updated'
  /**
   * 採用せず既存行を残し、何も書かなかった（古い採録だった / 壊れた採録だった）。
   * 理由で値を分けないのは、投函した拡張は「自分が何を送ったか」を知っているため
   * （壊れた採録を送ったのか、溜めていた古い採録を送ったのかは呼び出し側で分かる）。
   * 運用側で理由を切り分けるための情報は logger.warn の文面に出す
   */
  | 'kept';

/** 買った事実を書いたか。`none` は封筒に purchase が無かった（買っていない商品） */
export type SavePurchaseOutcome = 'created' | 'updated' | 'none';

export type SaveCollectedResult = {
  /** 解決したプラットフォームが仮登録のときだけ true（それ以外はキーごと出さない） */
  platformProvisional?: true;
  /** 採録行の id。'kept' のときは残した既存行の id */
  id: number;
  outcome: SaveCollectedOutcome;
  /**
   * 解決済みの Platform id。呼び出し側がサムネイルの保存先を決めるのに使う。
   * 名前からの解決はここでしかやらないので、返さないと呼び出し側が同じ引きを繰り返す
   */
  platformId: number;
  /**
   * 正規化済みの externalId。サムネイルの保存鍵はこれと platformId から決まるので、
   * 呼び出し側に正規化をやり直させると、片方の規則を変えた時に鍵がずれる
   */
  externalId: string;
  /** 姿の outcome とは**独立した軸**。`kept` でも購入は書かれうる */
  purchase: SavePurchaseOutcome;
};

/**
 * 届いた採録が既存行より**古い姿**かどうか（＝ stale）。
 *
 * ## なぜ受信順ではなく collectedAt を見るのか
 * 拡張はサーバに繋がらない間ローカルへ採録を溜め、後からまとめて投函する
 * （`CollectedMetadata.receivedAt` の設計もそれを前提にしている）。そのため
 * **到着順は採録順と一致しない**:
 * - オフラインで溜めた3日前の姿が、さっき採録した姿の**後に**届く
 * - 複数端末が同じ商品ページをそれぞれ採録し、順不同で届く
 *
 * 履歴を持たない（1商品1行）ので、受信順で無条件に上書きすると古い姿が新しい姿を潰し、
 * しかも元に戻せない。「常に一番新しい姿が残る」を保つには、行が持つ collectedAt と
 * 比べるしかない。
 *
 * 同時刻は stale としない — 同じ姿の再送（拡張のリトライ、複数端末からの同一投函）は
 * 書いても結果が変わらないので、通して冪等に振る舞わせる。
 */
function isStale(existingCollectedAt: Date, incomingCollectedAt: Date): boolean {
  return incomingCollectedAt.getTime() < existingCollectedAt.getTime();
}

/**
 * 上書きしてよいかを決める。規則は2つで、**古さの規則が先に効く**。
 *
 * 1. **古い採録で新しい行を潰さない**（`isStale` の JSDoc 参照）。
 * 2. **壊れた採録で成功した採録を潰さない**。サイト改装でセレクタが外れると、拡張は
 *    必須項目を取れないまま（missing 非空で）投函を続ける。無条件に上書きすると、
 *    それまで正しく取れていた採録が空同然の行で置き換わり、しかも元に戻す手段が無い
 *    （履歴を持たないため）。壊れた投函は捨てる方が損失が小さい。
 *
 * 規則2 では、既存が無い場合と既存も壊れている場合は書く。前者は「壊れていること」を
 * 可視化するため（行が無いと、採録が壊れているのか誰も投函していないのか区別が付かない）、
 * 後者は新しい方が現在のページの実態に近いため。
 *
 * **順序の意味**: 「古いが成功した採録」と「新しいが壊れた既存行」が衝突した時、規則1 が
 * 先なので**据え置く**。古い姿は成功していても現在のページの姿とは限らず、これを通すと
 * 「一番新しい姿が残る」という不変条件が missing の状態次第で崩れる。壊れた行を直したい
 * なら拡張がそのページを採録し直せばよく、その投函は collectedAt が新しいので必ず通る。
 */
function canOverwrite(
  existingMissing: string,
  existingCollectedAt: Date,
  incomingBroken: boolean,
  incomingCollectedAt: Date
): boolean {
  if (isStale(existingCollectedAt, incomingCollectedAt)) return false;
  if (!incomingBroken) return true;
  return existingMissing !== EMPTY_MISSING;
}

/** 購入日の列。スキーマを通った値だけが来るので、読めないことは無い */
function purchasedColumns(purchasedAt: string): { purchasedAt: Date; purchasedTimeKnown: boolean } {
  const parsed = parseAcquiredAtInput(purchasedAt);
  if (!parsed) throw new Error(`purchase.purchasedAt を読めません: ${purchasedAt}`);
  return { purchasedAt: parsed.acquiredAt, purchasedTimeKnown: parsed.acquiredTimeKnown };
}

export async function saveCollected(
  db: PrismaClient,
  envelope: CollectedEnvelope
): Promise<SaveCollectedResult> {
  const platform = await ensureInboxPlatform(db, {
    name: envelope.platform,
    url: envelope.url,
    type: 'purchase',
    declaredType: envelope.platformType
  });
  const platformId = platform.id;
  const provisionalFlag = platform.provisional ? { platformProvisional: true as const } : {};
  const externalId = envelope.externalId.normalize('NFC');

  const existing = await db.collectedMetadata.findUnique({
    where: { platformId_externalId: { platformId, externalId } },
    select: { id: true, missing: true, collectedAt: true, price: true }
  });

  // 購入は姿の採否と無関係に後勝ち。封筒に無ければ列に触らない（消さない）
  const purchase = envelope.purchase;
  const purchaseData = purchase
    ? {
        // 日付だけは時刻不明の暦の日付（UTC 0 時）。読み方は価格記録の取得日と同じ
        ...purchasedColumns(purchase.purchasedAt),
        price: purchase.price,
        currency: purchase.currency
      }
    : null;
  const purchaseOutcome: SavePurchaseOutcome = !purchaseData
    ? 'none'
    : existing?.price != null
      ? 'updated'
      : 'created';

  // 封筒では文字列のまま運ばれてくる（往復で表現を変えないため）ので、ここで Date にする
  const collectedAt = new Date(envelope.collectedAt);
  const incomingBroken = envelope.missing.length > 0;
  if (
    existing &&
    !canOverwrite(existing.missing, existing.collectedAt, incomingBroken, collectedAt)
  ) {
    // 据え置きの理由は outcome では区別しないので、運用で切り分けられるよう文面を分ける
    const stale = isStale(existing.collectedAt, collectedAt);
    const reason = stale
      ? '既存より古い採録が届いたため、既存の採録を残しました'
      : '必須項目が欠けた採録が届いたため、既存の採録を残しました';
    logger.warn('inbox', reason, {
      platformId,
      externalId,
      missing: envelope.missing,
      moduleVersion: envelope.moduleVersion,
      collectedAt: envelope.collectedAt,
      existingCollectedAt: existing.collectedAt.toISOString()
    });
    // 姿は据え置くが、購入は別の規則（無条件後勝ち）なので書く
    if (purchaseData) {
      await db.collectedMetadata.update({ where: { id: existing.id }, data: purchaseData });
    }
    return {
      id: existing.id,
      outcome: 'kept',
      platformId,
      externalId,
      purchase: purchaseOutcome,
      ...provisionalFlag
    };
  }

  const harvest = {
    url: envelope.url,
    // Dashboard.body と同じ流儀。検証は collectedPayloadSchema 側で終わっている
    payload: JSON.stringify(envelope.payload),
    // 検索と並び順のための写し。表示は payload 側を読む（schema のコメント参照）
    title: envelope.payload.title ?? null,
    moduleVersion: envelope.moduleVersion,
    missing: JSON.stringify(envelope.missing),
    collectedAt
  };

  if (existing) {
    await db.collectedMetadata.update({
      where: { id: existing.id },
      // 上書き後の行は「今届いた採録」を表すので receivedAt も進める
      // （@default(now()) は create にしか効かず、放っておくと初回受信時刻のまま嘘になる）
      data: { ...harvest, ...(purchaseData ?? {}), receivedAt: new Date() }
    });
    return {
      id: existing.id,
      outcome: 'updated',
      platformId,
      externalId,
      purchase: purchaseOutcome,
      ...provisionalFlag
    };
  }

  const created = await db.collectedMetadata.create({
    data: { platformId, externalId, ...harvest, ...(purchaseData ?? {}) },
    select: { id: true }
  });
  return {
    id: created.id,
    outcome: 'created',
    platformId,
    externalId,
    purchase: purchaseOutcome,
    ...provisionalFlag
  };
}
