import fs from 'fs';
import { Prisma, type PrismaClient } from '../prismaClient';
import { applyContentUpdate } from '../contents/applyContentUpdate';
import { buildPriceRecordData } from '../priceRecordUtils';
import { processThumbnail, writeContentThumbnailFile } from '../thumbnail';
import { resolveIconAbsolutePath } from '../entityIcon';
import type { ContentUpdateBody } from '../../routes/contents/updateSchema';
import type { RowWrite } from './applyPlanTypes';

/**
 * 採録の一括反映の書き込み本体。`RowWrite`（`planRow.ts` が組み立てた指示）を 1 行ぶん実行する。
 *
 * ## 1 行 1 トランザクション
 * 作品の更新・価格記録・紹介文・取り込み印は同じ `$transaction` の中で書く。
 * **サムネイルのファイル書き込みだけは例外** —— ディスクへの書き込みはそもそも
 * SQLite のトランザクションに乗らない（`master-csv.ts` の VACUUM INTO と同じ理由で、
 * 重い/ロールバックできない副作用は tx を開く前に済ませる）。ファイルを書いた後、
 * その結果（data 相対パス）を他のフィールドと同じ `applyContentUpdate` 呼び出しに混ぜて
 * tx の中で DB へ反映することで、少なくとも DB 側の一貫性は保つ。
 *
 * ## 失敗はそのまま投げる
 * 呼び出し側（`routes/inbox/apply.ts` のタスク）が 1 行の失敗を記録して次へ進める設計なので、
 * ここで握りつぶさない。
 */
export async function applyRow(
  db: PrismaClient,
  dataDir: string,
  write: RowWrite
): Promise<'applied' | 'skipped'> {
  const hasWork =
    write.update !== null ||
    write.paid !== null ||
    write.list !== null ||
    write.description !== null ||
    write.thumbnailPath !== null;
  if (!hasWork) return 'skipped';

  // サムネイルは tx の外で先に書く（ファイル IO は tx に乗らない）。取得元は採録の
  // サムネイル（data 相対）で、DB 由来の値だが `resolveIconAbsolutePath` で dataDir の
  // 外を指さないことを念のため確かめてから読む
  let thumbnailRelPath: string | null = null;
  if (write.thumbnailPath !== null) {
    const sourcePath = resolveIconAbsolutePath(dataDir, write.thumbnailPath);
    const raw = await fs.promises.readFile(sourcePath);
    const processed = await processThumbnail(raw);
    thumbnailRelPath = await writeContentThumbnailFile(db, dataDir, write.contentId, processed);
  }

  const update: ContentUpdateBody | null =
    write.update !== null || thumbnailRelPath !== null
      ? {
          ...(write.update ?? {}),
          ...(thumbnailRelPath !== null ? { thumbnailPath: thumbnailRelPath } : {})
        }
      : null;

  await db.$transaction(async (tx) => {
    if (update !== null) {
      await applyContentUpdate(tx, write.contentId, update, { touchAccessedAt: false });
    }

    let paidRecordId: string | null = null;
    if (write.paid !== null) {
      paidRecordId = await upsertPriceRecord(tx, write.contentId, 'paid', write.paid);
    }
    if (write.list !== null) {
      await upsertPriceRecord(tx, write.contentId, 'list', write.list);
    }
    if (write.description !== null) {
      await tx.content.update({
        where: { id: write.contentId },
        data: { description: write.description }
      });
    }
    if (write.linkPurchase && paidRecordId !== null) {
      await tx.collectedMetadata.update({
        where: { id: write.collectedId },
        data: { priceRecordId: paidRecordId }
      });
    }
  });

  return 'applied';
}

type PriceInput = {
  price: number;
  currency: string;
  acquiredAt?: Date;
  acquiredTimeKnown?: boolean;
  recordId: string | null;
};

/**
 * 価格記録を作る/上書きする。**既存があれば同じ行を更新し、id を変えない** ——
 * `CollectedMetadata.priceRecordId`（取り込み印）や他の参照が生きたまま残る
 * （`routes/priceRecords.ts` の PATCH と同じ理由）。
 */
async function upsertPriceRecord(
  tx: Prisma.TransactionClient,
  contentId: number,
  priceType: 'paid' | 'list',
  input: PriceInput
): Promise<string> {
  const data = buildPriceRecordData({
    contentId,
    priceType,
    price: input.price,
    currency: input.currency,
    // 毎回 resolveBaseAmount に決め直させる（priceRecords.ts の PATCH と同じ理由）
    baseAmount: null,
    ...(input.acquiredAt ? { acquiredAt: input.acquiredAt } : {}),
    ...(input.acquiredTimeKnown !== undefined ? { acquiredTimeKnown: input.acquiredTimeKnown } : {})
  });
  if (input.recordId !== null) {
    // priceType / contentId は変えない（routes/priceRecords.ts の PATCH と同じ理由）
    const { priceType: _priceType, contentId: _contentId, ...updatable } = data;
    const updated = await tx.priceRecord.update({ where: { id: input.recordId }, data: updatable });
    return updated.id;
  }
  const created = await tx.priceRecord.create({ data });
  return created.id;
}
