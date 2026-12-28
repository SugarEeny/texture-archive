import type { PrismaClient } from '../prismaClient';
import { comparePageOrder } from './pageOrder';
import type { DiffFamily } from './resolveFamily';
import type { FamilyPage } from './types';

const IMAGE_META_SELECT = {
  contentId: true,
  fileIndex: true,
  entryIndex: true,
  pHash64: true,
  pHash256: true,
  width: true,
  height: true,
  filePath: true,
  fileName: true
} as const;

/**
 * 家族の全メンバーの ImageMeta を FamilyPage[] にして表示順（`comparePageOrder`）で返す。
 *
 * 1 家族 1 クエリ。N ≤ 1500 想定（上限は計算側の `DIFF_MAX_PAGES` が持つ）。
 *
 * pHash が空の行（PDF 由来）もそのまま返す。ここで落とすと「家族の総ページ数」が
 * 数えられなくなる — 縮退・空ハッシュの除外は前段 `collectDiffPairCandidates` の役目。
 */
export async function loadFamilyPages(db: PrismaClient, family: DiffFamily): Promise<FamilyPage[]> {
  const memberIndexByContentId = new Map(family.members.map((m) => [m.contentId, m.memberIndex]));

  const rows = await db.imageMeta.findMany({
    where: { contentId: { in: family.members.map((m) => m.contentId) } },
    select: IMAGE_META_SELECT
  });

  const pages: FamilyPage[] = rows.map((r) => ({
    contentId: r.contentId,
    fileIndex: r.fileIndex,
    entryIndex: r.entryIndex,
    // family.members から引いたキーなので必ず見つかる（見つからなければ呼び出し側の不整合）
    memberIndex: memberIndexByContentId.get(r.contentId)!,
    pHash64: r.pHash64,
    pHash256: r.pHash256,
    width: r.width,
    height: r.height,
    filePath: r.filePath,
    fileName: r.fileName
  }));

  return pages.sort(comparePageOrder);
}
