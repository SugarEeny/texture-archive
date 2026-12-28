import type { PrismaClient } from './prismaClient';
import { computeProgressPercent, computeIsCompleted } from './progressUtils';

export interface ItemProgress {
  progressPercent: number;
  isCompleted: boolean;
}

/**
 * 棚に並べる作品（シリーズの兄弟・関連付けの相手）の閲覧者ごとの進捗を、まとめて 1 回で引く。
 *
 * 可視性は見ない。呼び出し側が絞り込み済みの id を渡すこと。
 * ファイル未登録・尺不明で確定できない作品は 0% 扱い。棚では全部の同じ位置にバーが
 * 出ていないと「どこまで読んだか」を横に流し読みできない。
 */
export async function loadItemProgress(
  db: PrismaClient,
  contentIds: number[],
  userId: string
): Promise<Map<number, ItemProgress>> {
  if (contentIds.length === 0) return new Map();
  const rows = await db.content.findMany({
    where: { id: { in: contentIds } },
    select: {
      id: true,
      contentTypeId: true,
      contentFiles: { select: { fileIndex: true, length: true } },
      contentProgress: {
        where: { userId },
        select: { fileIndex: true, position: true, isFinished: true }
      }
    }
  });
  return new Map(
    rows.map((r) => [
      r.id,
      {
        progressPercent:
          computeProgressPercent(r.contentFiles, r.contentProgress, r.contentTypeId) ?? 0,
        isCompleted: computeIsCompleted(r.contentFiles.length, r.contentProgress)
      }
    ])
  );
}
