import type { PrismaClient } from '../prismaClient';
import { validateFileSource, type FileSourceRejection, type WorkForPlan } from './fileSourcePlan';

/**
 * 「実体を片方に寄せる」下見。数えるだけで何も変えない。
 *
 * 下見と本実行はエンドポイントを分ける（dryRun フラグにしない）。フラグは
 * 付け忘れが即データ破壊になり、この操作には undo が無いため。
 */

export interface FileSourcePreview {
  ok: boolean;
  reason?: FileSourceRejection;
  message?: string;
  /** 借り手の実体を消すことで空くバイト数 */
  freedBytes: number;
  fileCount: number;
  /** 貸し元へ移す（または捨てる）件数 */
  progressCount: number;
  bookmarkCount: number;
  /** 指す先のページが無くなるので必ず消える件数 */
  annotationCount: number;
}

const EMPTY = {
  freedBytes: 0,
  fileCount: 0,
  progressCount: 0,
  bookmarkCount: 0,
  annotationCount: 0
};

/** 検証に要る形で 1 作品を読む */
export async function loadWorkForPlan(db: PrismaClient, id: number): Promise<WorkForPlan | null> {
  const row = await db.content.findUnique({
    where: { id },
    select: { id: true, path: true, fileSourceContentId: true, parentContentId: true }
  });
  if (row === null) return null;
  const borrowers = await db.content.count({ where: { fileSourceContentId: id } });
  return { ...row, hasBorrowers: borrowers > 0 };
}

export async function previewFileSource(
  db: PrismaClient,
  input: { borrowerId: number; lenderId: number }
): Promise<FileSourcePreview> {
  const [borrower, lender] = await Promise.all([
    loadWorkForPlan(db, input.borrowerId),
    loadWorkForPlan(db, input.lenderId)
  ]);
  const check = validateFileSource(borrower, lender);
  if (!check.ok) return { ok: false, reason: check.reason, message: check.message, ...EMPTY };

  const [files, progressCount, bookmarkCount, annotationCount] = await Promise.all([
    db.contentFile.findMany({ where: { contentId: input.borrowerId }, select: { fileSize: true } }),
    db.contentProgress.count({ where: { contentId: input.borrowerId } }),
    db.contentBookmark.count({ where: { contentId: input.borrowerId } }),
    db.contentAnnotation.count({ where: { contentId: input.borrowerId } })
  ]);
  const freedBytes = files.reduce(
    (sum, f) => sum + (f.fileSize === null ? 0 : Number(f.fileSize)),
    0
  );

  return {
    ok: true,
    freedBytes,
    fileCount: files.length,
    progressCount,
    bookmarkCount,
    annotationCount
  };
}
