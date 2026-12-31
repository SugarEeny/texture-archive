// 採録の右パネル（見出し → 操作 → 似た作品 → 基本 → 購入 → クレジット → タグ → 説明文 →
// サイト固有の項目 → フッター）が使う表示行の組み立て。純関数（API 呼び出しは持たない）。
//
// 型は境界の中立側（サーバの Prisma 非依存な型ファイル）から取る。API クライアント経由に
// すると fetch 依存の型まで引き込み、同じ純関数をサーバから再利用できなくなる
// （buildCollectedMetadata.ts と同じ理由）。
import type {
  CollectedItem,
  CollectedResolved
} from '../../../server/helpers/inbox/collectedDtoTypes';
import { formatDateTimeForDisplay } from '../formatters';
import { formatAmountWithCode } from '../formatPrice';
import { releaseDateLabelOf } from '../releaseDateLabel';
import { formatPurchaseDay, formatReleaseDateTime, isDateOnly } from '../releaseDateTime';
import { canonicalTags } from './canonicalTags';

export interface FactRow {
  label: string;
  value: string;
}

export interface CollectedFacts {
  /** 日付 / 作品形式 / 年齢区分 / 定価 / パブリッシャー or 代表者（サークル・作者）/ 記事本文の文字数。呼び名は種別で決まる。値が無い行は出さない */
  basic: FactRow[];
  /** 買った事実。resolved が無い間は null（読み込み中）、resolved があって purchase が無ければ 'none' */
  purchase: { purchasedAt: string; amount: string; linked: boolean } | 'none' | null;
  credits: { name: string; role: string }[];
  /** 登録済みのタグは本来の名前で 1 つずつ。resolved が無い間は届いた表記のまま */
  tags: string[];
  /** payload.extra を key: value で。配列は ', ' で結合 */
  extras: FactRow[];
  /** 「採録 2026/09/05 22:44 · 受信 2026/09/05 22:44 · モジュール v1」 */
  footer: string;
}

/** 「1,320 JPY」の形。通貨コードが無ければ数値だけ返す */
function formatMoney(amount: number, currency: string | undefined): string {
  return currency ? formatAmountWithCode(amount, currency) : amount.toLocaleString('ja-JP');
}

function buildBasic(item: CollectedItem, platformType: string | null): FactRow[] {
  const { payload } = item;
  const rows: FactRow[] = [];
  // 日時（payload.releasedAt）があれば端末の TZ で時刻まで。日付だけなら暦の日付のまま
  const released = formatReleaseDateTime(payload.releaseDate, payload.releasedAt);
  if (released) {
    rows.push({ label: releaseDateLabelOf(platformType), value: released });
  }
  if (payload.workFormat !== undefined) {
    rows.push({ label: '作品形式', value: payload.workFormat });
  }
  if (payload.ageRating !== undefined) {
    rows.push({ label: '年齢区分', value: payload.ageRating });
  }
  if (payload.price !== undefined) {
    rows.push({ label: '定価', value: formatMoney(payload.price, payload.currency) });
  }
  // publisher と primaryCreator は別物（パブリッシャー or 代表者の1行だけ出す）。
  // publisher があればそちらを優先し、primaryCreator は基本欄には出さない（クレジット欄に別途出る）
  if (payload.publisher !== undefined) {
    rows.push({ label: 'パブリッシャー', value: payload.publisher });
  } else if (payload.primaryCreator !== undefined) {
    rows.push({ label: '作者', value: payload.primaryCreator });
  }
  // 本文は一覧・単品の DTO に載らない（文字数だけ）。読むのは取り込んだ後の記事タブ
  if (item.articleBodyLength !== null) {
    rows.push({
      label: '記事本文',
      value: `${item.articleBodyLength.toLocaleString('ja-JP')} 文字`
    });
  }
  return rows;
}

function buildPurchase(resolved: CollectedResolved | null): CollectedFacts['purchase'] {
  if (resolved === null) return null;
  const { purchase } = resolved;
  if (purchase === null) return 'none';
  return {
    // 日付だけの購入日（時刻不明）は日付だけ。無い時刻を出さない
    purchasedAt: isDateOnly(purchase.purchasedAt)
      ? formatPurchaseDay(purchase.purchasedAt)
      : formatDateTimeForDisplay(purchase.purchasedAt),
    amount: formatMoney(purchase.price, purchase.currency),
    linked: purchase.linked
  };
}

function buildTags(item: CollectedItem, resolved: CollectedResolved | null): string[] {
  if (resolved === null) return item.payload.tagNames;
  return [...new Set(canonicalTags(resolved.resolved.tags).map((t) => t.name))];
}

function buildExtras(item: CollectedItem): FactRow[] {
  const extra = item.payload.extra;
  if (!extra) return [];
  return Object.entries(extra).map(([label, value]) => ({
    label,
    value: Array.isArray(value) ? value.join(', ') : String(value)
  }));
}

function buildFooter(item: CollectedItem): string {
  const collectedAt = formatDateTimeForDisplay(item.collectedAt);
  const receivedAt = formatDateTimeForDisplay(item.receivedAt);
  return `採録 ${collectedAt} · 受信 ${receivedAt} · モジュール v${item.moduleVersion}`;
}

/**
 * クレジットは resolved（対応表で引けた id）を使わず、常に payload の表記のまま出す。
 * タグは別名を本来の名前へまとめるので resolved を使う（無い間は payload の表記）。
 * `platformType` は採録の行き先の種別（呼び出し側が collectedDestinationKind で引く。マスタに
 * 無ければ null）。基本欄の呼び名（日付・代表者）はこれで決まる。渡し忘れを型で拾うため必須
 */
export function buildCollectedFacts(
  item: CollectedItem,
  resolved: CollectedResolved | null,
  platformType: string | null
): CollectedFacts {
  return {
    basic: buildBasic(item, platformType),
    purchase: buildPurchase(resolved),
    credits: item.payload.creators.map((c) => ({ name: c.name, role: c.sourceRole })),
    tags: buildTags(item, resolved),
    extras: buildExtras(item),
    footer: buildFooter(item)
  };
}
