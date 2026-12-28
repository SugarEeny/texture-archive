import type { PrismaClient } from '../prismaClient';
import { DIFF_GROUP_VERSION } from './diffGroupConstants';
import type { DiffGroup } from './types';

/**
 * 差分グループの保存。**member 行を書く経路はここだけ**（`rootContentId` は `contentId` から
 * 導ける冗長列なので、書き手を 1 つに絞って食い違いを作らない）。
 *
 * 家族（本体 + バリアント）単位で「全消し → 全書き」する。groupNo は再採番されるので
 * 部分更新にしない。`@@unique([contentId, fileIndex, entryIndex])` は image 種別
 * （entryIndex = null）で発火しないため、この制約には依存しない。
 *
 * - `computed`: 自動計算の結果。本体の `diffGroupVersion` / `diffGroupedAt` を立て、
 *   `diffGroupsEditedAt` を null に戻す（keep リビルド後の再計算で手動修正が消えるのはこの経路）
 * - `edited`: 人の手直し。行だけ差し替えて `diffGroupsEditedAt` を立てる。版と計算日時は据え置く
 *
 * 状態列は本体（root）だけが持つ。子バリアントの列は常に null。
 */
export type PersistDiffGroupsMode = 'computed' | 'edited';

export async function persistDiffGroups(
  db: PrismaClient,
  rootContentId: number,
  groups: readonly DiffGroup[],
  mode: PersistDiffGroupsMode
): Promise<void> {
  const rows = groups.flatMap((g) =>
    g.pages.map((p) => ({
      rootContentId,
      contentId: p.contentId,
      groupNo: g.groupNo,
      fileIndex: p.fileIndex,
      entryIndex: p.entryIndex,
      filePath: p.filePath,
      fileName: p.fileName
    }))
  );
  const now = new Date();
  const rootData =
    mode === 'computed'
      ? { diffGroupVersion: DIFF_GROUP_VERSION, diffGroupedAt: now, diffGroupsEditedAt: null }
      : { diffGroupsEditedAt: now };

  await db.$transaction(async (tx) => {
    await tx.contentDiffGroupMember.deleteMany({ where: { rootContentId } });
    if (rows.length > 0) {
      await tx.contentDiffGroupMember.createMany({ data: rows });
    }
    await tx.content.update({ where: { id: rootContentId }, data: rootData });
  });
}

/** 保存されている member 行。表示・手動修正の材料 */
export interface DiffGroupMemberRow {
  contentId: number;
  groupNo: number;
  fileIndex: number;
  entryIndex: number | null;
  filePath: string | null;
  fileName: string | null;
}

/** 家族の member 行を groupNo 順に読む（同じグループ内の並びは呼び出し側が `comparePageOrder` で決める） */
export async function readDiffGroupRows(
  db: PrismaClient,
  rootContentId: number
): Promise<DiffGroupMemberRow[]> {
  return db.contentDiffGroupMember.findMany({
    where: { rootContentId },
    orderBy: [{ groupNo: 'asc' }, { id: 'asc' }],
    select: {
      contentId: true,
      groupNo: true,
      fileIndex: true,
      entryIndex: true,
      filePath: true,
      fileName: true
    }
  });
}
