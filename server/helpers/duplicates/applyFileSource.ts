import { HttpError } from '../HttpError';
import type { PrismaClient } from '../prismaClient';
import { invalidateStatsCache } from '../stats/statsCache';
import { invalidateStorageUsageCache } from '../storage/usage/cache';
import { validateFileSource } from './fileSourcePlan';
import { loadWorkForPlan, previewFileSource } from './previewFileSource';
import { purgePayloadFiles } from './purgePayloadFiles';

/**
 * 実体を片方に寄せる。借り手はファイルを捨て、貸し元の実体を参照して生き続ける。
 *
 * **DB を先に、ファイルを後に**変える。逆にすると「ファイルは消えたのに借用関係が
 * 記録されていない」＝復旧できない状態が作れてしまう。DB 先なら最悪でも
 * 「借り手なのにファイルが残っている」だけで、ストレージ画面に孤児として見え、
 * 再実行で回収できる。
 */

export type TransferChoice = 'transfer' | 'discard';

export interface ApplyFileSourceInput {
  borrowerId: number;
  lenderId: number;
  /** 借り手に残っている読書位置を貸し元へ移すか捨てるか */
  progress: TransferChoice;
  bookmarks: TransferChoice;
}

export interface FileSourceResult {
  freedBytes: number;
  transferredProgress: number;
  transferredBookmarks: number;
  removedAnnotations: number;
}

export async function applyFileSource(
  db: PrismaClient,
  dataDir: string,
  input: ApplyFileSourceInput
): Promise<FileSourceResult> {
  const { borrowerId, lenderId } = input;
  const [borrower, lender] = await Promise.all([
    loadWorkForPlan(db, borrowerId),
    loadWorkForPlan(db, lenderId)
  ]);
  // 下見と同じ検証をここでも通す。下見を経ずに直接叩かれても弾けるようにする
  const check = validateFileSource(borrower, lender);
  if (!check.ok) throw new HttpError(409, check.message, { reason: check.reason });

  const preview = await previewFileSource(db, { borrowerId, lenderId });
  const borrowerPath = borrower?.path ?? null;

  let transferredProgress = 0;
  let transferredBookmarks = 0;

  // Phase 1: DB の付け替え。原子的に行う
  await db.$transaction(async (tx) => {
    // 指す先のページが無くなるので注釈・ページ属性は残せない
    // （ContentAnnotationTag は Cascade で消える）
    await tx.contentAnnotation.deleteMany({ where: { contentId: borrowerId } });
    await tx.contentPageAttribute.deleteMany({ where: { contentId: borrowerId } });

    if (input.progress === 'transfer') {
      transferredProgress = await mergeProgress(tx, borrowerId, lenderId);
    } else {
      await tx.contentProgress.deleteMany({ where: { contentId: borrowerId } });
    }

    if (input.bookmarks === 'transfer') {
      // しおりには複合ユニークが無いのでそのまま移せる
      const moved = await tx.contentBookmark.updateMany({
        where: { contentId: borrowerId },
        data: { contentId: lenderId }
      });
      transferredBookmarks = moved.count;
    } else {
      await tx.contentBookmark.deleteMany({ where: { contentId: borrowerId } });
    }

    // 実体が無くなるので、実体から導かれるものは全部落とす
    await tx.imageMeta.deleteMany({ where: { contentId: borrowerId } });
    await tx.contentFingerprint.deleteMany({ where: { contentId: borrowerId } });
    await tx.audioFingerprint.deleteMany({ where: { contentId: borrowerId } });
    await tx.contentFile.deleteMany({ where: { contentId: borrowerId } });

    await tx.content.update({
      where: { id: borrowerId },
      data: { fileSourceContentId: lenderId }
    });
  });

  // Phase 2: 低速 I/O とキャッシュ無効化。トランザクションの外でやる
  // （SQLite の書込ロックを長時間持たない）
  await purgePayloadFiles(dataDir, borrowerPath, borrowerId);
  invalidateStorageUsageCache();
  invalidateStatsCache('library');

  return {
    freedBytes: preview.freedBytes,
    transferredProgress,
    transferredBookmarks,
    removedAnnotations: preview.annotationCount
  };
}

/**
 * 読書位置を貸し元へ寄せる。
 *
 * `@@unique([userId, contentId, fileIndex])` があるので、同じ利用者・同じファイルの
 * 行が両側にあると衝突する。**情報を失わないよう、進んでいる位置と読了フラグの
 * 良い方を残す**（片方を黙って捨てない）。
 */
async function mergeProgress(
  tx: Parameters<Parameters<PrismaClient['$transaction']>[0]>[0],
  borrowerId: number,
  lenderId: number
): Promise<number> {
  const [fromBorrower, fromLender] = await Promise.all([
    tx.contentProgress.findMany({ where: { contentId: borrowerId } }),
    tx.contentProgress.findMany({ where: { contentId: lenderId } })
  ]);
  const lenderByKey = new Map(fromLender.map((p) => [`${p.userId}:${p.fileIndex}`, p]));

  for (const bp of fromBorrower) {
    const lp = lenderByKey.get(`${bp.userId}:${bp.fileIndex}`);
    if (lp === undefined) continue;
    // 衝突。貸し元側に良い方をまとめて、借り手側の行は捨てる
    await tx.contentProgress.update({
      where: { id: lp.id },
      data: {
        position: Math.max(lp.position, bp.position),
        isFinished: lp.isFinished || bp.isFinished
      }
    });
    await tx.contentProgress.delete({ where: { id: bp.id } });
  }

  const moved = await tx.contentProgress.updateMany({
    where: { contentId: borrowerId },
    data: { contentId: lenderId }
  });
  return moved.count;
}
