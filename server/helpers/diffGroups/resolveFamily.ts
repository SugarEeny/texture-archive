import type { PrismaClient } from '../prismaClient';

/**
 * 差分グループ計算 1 単位の「家族」= 本体（root、parentContentId が null）+ 子バリアント
 * （childVariants）。順序は id 昇順で固定する（`variantGroup.ts` の `buildVariantGroup` と
 * 同じ規則。バリアント並び順の唯一の正）。
 *
 * **実体の借り手（`fileSourceContentId != null`）の子は members から除く。**
 * `applyFileSource` が借り手の ImageMeta / ContentFile を消しているため、ページを
 * 解決できない（読んでも常に 0 ページになるだけで、家族に混ぜる意味が無い）。
 * ただし本体自身が借り手の場合は memberIndex 0 として残す — 家族には代表が要る。
 *
 * 子の論理削除（`deletedAt`）は行として DB に残る。ここで家族から除外し、
 * `persistDiffGroups` の保存対象（member 行）を家族の実体だけに絞る。
 */
export interface FamilyMember {
  contentId: number;
  /** 0 = 本体、1.. = 子バリアント（id 昇順） */
  memberIndex: number;
  contentTypeId: string;
  path: string | null;
  maturityRatingId: string | null;
  updatedAt: Date;
}

export interface DiffFamily {
  rootId: number;
  members: FamilyMember[];
}

const FAMILY_ROW_SELECT = {
  id: true,
  contentTypeId: true,
  path: true,
  maturityRatingId: true,
  updatedAt: true,
  fileSourceContentId: true
} as const;

type FamilyRow = {
  id: number;
  contentTypeId: string;
  path: string | null;
  maturityRatingId: string | null;
  updatedAt: Date;
  fileSourceContentId: number | null;
};

function toMember(row: FamilyRow, memberIndex: number): FamilyMember {
  return {
    contentId: row.id,
    memberIndex,
    contentTypeId: row.contentTypeId,
    path: row.path,
    maturityRatingId: row.maturityRatingId,
    updatedAt: row.updatedAt
  };
}

/**
 * contentId は本体でも子でもよい。作品が無い / 論理削除済み / 本体が論理削除済みなら null。
 */
export async function resolveFamily(
  db: PrismaClient,
  contentId: number
): Promise<DiffFamily | null> {
  const anchor = await db.content.findUnique({
    where: { id: contentId },
    select: { id: true, parentContentId: true, deletedAt: true }
  });
  if (!anchor || anchor.deletedAt) return null;

  const rootId = anchor.parentContentId ?? anchor.id;

  const rows: FamilyRow[] = await db.content.findMany({
    where: { OR: [{ id: rootId }, { parentContentId: rootId }], deletedAt: null },
    orderBy: { id: 'asc' },
    select: FAMILY_ROW_SELECT
  });

  const root = rows.find((r) => r.id === rootId);
  if (!root) return null;

  // rows は id 昇順のまま。root 自身は fileSourceContentId を問わず必ず残す
  const children = rows.filter((r) => r.id !== rootId && r.fileSourceContentId == null);

  const members: FamilyMember[] = [
    toMember(root, 0),
    ...children.map((c, i) => toMember(c, i + 1))
  ];

  return { rootId, members };
}
