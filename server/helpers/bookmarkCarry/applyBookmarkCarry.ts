import type { PrismaClient } from '../prismaClient';
import type { BookmarkUpdate } from './planBookmarkCarry';

/** 付け替え（updates）と削除（deletes）を 1 トランザクションで適用する */
export async function applyBookmarkCarry(
  db: PrismaClient,
  updates: readonly BookmarkUpdate[],
  deletes: readonly number[]
): Promise<void> {
  if (updates.length === 0 && deletes.length === 0) return;
  await db.$transaction([
    ...updates.map((u) =>
      db.contentBookmark.update({
        where: { id: u.id },
        data: {
          fileIndex: u.fileIndex,
          positionStart: u.positionStart,
          filePath: u.filePath,
          fileName: u.fileName
        }
      })
    ),
    db.contentBookmark.deleteMany({ where: { id: { in: [...deletes] } } })
  ]);
}
