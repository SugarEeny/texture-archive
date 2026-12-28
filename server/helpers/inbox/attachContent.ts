import { HttpError } from '../HttpError';
import { logger } from '../logger';
import type { PrismaClient } from '../prismaClient';
import type { AttachContentResult, PurchaseLinkOutcome } from './attachTypes';

// 応答型はフロントも import するので Prisma 非依存の attachTypes.ts に置く。ここでは互換のため再 export
export type { AttachContentResult, PurchaseLinkOutcome };

/**
 * 採録と作品を結ぶ鍵 `(platformId, externalId)` を、既存の作品へ入れる。
 *
 * ## なぜ人の操作なのか
 * この鍵は**作品の同一性**を決める。拡張が自動で入れられる形にすると、サイト側の
 * 商品 ID を1文字読み違えただけで別作品の購入が混ざる。しかも `Content` が持てる鍵は
 * 1組だけなので、間違えて入れると正しい方を入れられなくなる。だから
 * `POST /api/inbox/attach` は `contents:write`（＝拡張のキーでは叩けない）に置き、
 * 「この採録はこの作品だ」という判断を人に残す。
 *
 * ## 鍵と印しか書かない
 * 題名・タグ・説明文・サムネイルには一切触れない。メタデータの穴埋めは、項目ごとに
 * 取り込むかを選べる取り込みダイアログ（`src/components/add-content/metadata-import/`）の
 * 仕事で、ここで黙って上書きすると人が選んだ値が消える。
 * 例外は `url` で、**空のときだけ**採録元のページ URL を入れる（鍵と同じく同一性の情報で、
 * 埋まっていれば触らない）。
 *
 * ## 金額を書かない
 * **作品の支出（PriceRecord）を作るのはフォームだけ。** ここは人が取り込んだ購入に
 * 「この価格記録になった」という印（`CollectedMetadata.priceRecordId`）を張るだけで、
 * 金額の作成も上書きもしない。かつては投函と attach も paid を書いていたが、
 * 画面に出していない金額が勝手に増える（人から見て価格が勝手に入る）ので、書き手を
 * フォーム 1 つに絞った。
 */

export type AttachContentInput = {
  platformId: number;
  externalId: string;
  contentId: number;
  /**
   * 人が取り込みダイアログで購入を取り込んだか。true のときだけ、作品の価格記録へ
   * 印を張る。**既定は false**（＝取り込まなかったので未取り込みのまま残す）
   */
  recordPurchase: boolean;
};

/** 鍵が既に入っていて、しかも今回のものと違う。上書きすると1つ目の紐付けが壊れる */
function assertKeyFree(
  content: { platformId: number | null; externalId: string | null },
  platformId: number,
  externalId: string
): void {
  const hasKey = content.platformId !== null && content.externalId !== null;
  if (!hasKey) return;
  if (content.platformId === platformId && content.externalId === externalId) return;
  throw new HttpError(
    409,
    'この作品には既に別の作品IDが設定されています（1つの作品が持てるのは1組だけです）',
    { platformId: content.platformId, externalId: content.externalId }
  );
}

export async function attachContent(
  db: PrismaClient,
  { platformId, externalId, contentId, recordPurchase }: AttachContentInput
): Promise<AttachContentResult> {
  const nfcExternalId = externalId.normalize('NFC');

  return db.$transaction(async (tx) => {
    const content = await tx.content.findUnique({
      where: { id: contentId },
      select: { id: true, platformId: true, externalId: true, url: true }
    });
    if (!content) throw new HttpError(404, '作品が見つかりません');

    assertKeyFree(content, platformId, nfcExternalId);

    // 他の作品が既にその鍵を持っていれば複合 unique に当たる。P2002 を待たずここで
    // 突き返すのは、どの作品と衝突したかを返せるようにするため（contents/create.ts と同じ形）
    const owner = await tx.content.findUnique({
      where: { platformId_externalId: { platformId, externalId: nfcExternalId } },
      select: { id: true, title: true }
    });
    if (owner && owner.id !== contentId) {
      throw new HttpError(409, 'その作品IDは既に別の作品に使われています', {
        contentId: owner.id,
        title: owner.title
      });
    }

    const collected = await tx.collectedMetadata.findUnique({
      where: { platformId_externalId: { platformId, externalId: nfcExternalId } },
      select: { id: true, url: true, price: true, priceRecordId: true }
    });

    // url は空のときだけ埋める。採録が無ければそもそも入れる値が無い
    const url = content.url === null ? (collected?.url ?? null) : null;

    await tx.content.update({
      where: { id: contentId },
      data: { platformId, externalId: nfcExternalId, ...(url !== null ? { url } : {}) }
    });

    const purchase = await linkPurchase(tx, contentId, collected, recordPurchase);

    logger.info('inbox', 'Linked a collected item to content', {
      contentId,
      platformId,
      externalId: nfcExternalId,
      purchase
    });

    return { contentId, platformId, externalId: nfcExternalId, urlFilled: url !== null, purchase };
  });
}

/** `$transaction` のコールバックが受け取るクライアント */
type InboxTx = Parameters<Parameters<PrismaClient['$transaction']>[0]>[0];

/**
 * 人が取り込んだ購入に「この価格記録になった」印を張る。**金額は書かない。**
 *
 * 指し先はフォームが作った作品の `paid`。ちょうど1件のときだけ張るのは、0 件（人が
 * 金額欄を空にした）や 2 件以上（過去の手入力が残っている）で推測すると、後から
 * 「どの購入がどの支出か」を誰も辿れなくなるため。張れなければ未取り込みのまま残し、
 * `?linked=false` の一覧に出す（気付ける形にしておく）。
 */
async function linkPurchase(
  tx: InboxTx,
  contentId: number,
  collected: { id: number; price: unknown; priceRecordId: string | null } | null,
  recordPurchase: boolean
): Promise<PurchaseLinkOutcome> {
  if (!collected || collected.price === null) return 'none';
  if (!recordPurchase) return 'skipped';

  const paid = await tx.priceRecord.findMany({
    where: { contentId, priceType: 'paid' },
    select: { id: true }
  });
  if (paid.length !== 1) {
    logger.warn('inbox', 'Could not determine which price record to import the purchase into', {
      contentId,
      collectedId: collected.id,
      paidCount: paid.length
    });
    return 'unresolved';
  }

  await tx.collectedMetadata.update({
    where: { id: collected.id },
    data: { priceRecordId: paid[0]!.id }
  });
  return 'linked';
}
