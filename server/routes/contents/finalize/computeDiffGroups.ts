import type { StepCode } from '../../../helpers/finalizeStream';
import { computeAndPersistDiffGroups } from '../../../helpers/diffGroups/computeDiffGroups';
import { resolveFamily } from '../../../helpers/diffGroups/resolveFamily';
import { isViewableContentType } from '../../../helpers/viewerPaging';
import { logger } from '../../../helpers/logger';
import type { PrismaClient } from '../../../helpers/prismaClient';

/** テストで計算本体を差し替えるための注入口 */
export interface ComputeDiffGroupsAfterFinalizeDeps {
  compute?: typeof computeAndPersistDiffGroups;
}

/**
 * finalize の最後に、その作品の家族（本体 + バリアント）の差分グループを計算し直す。
 *
 * finalize はバリアントを後から増やす編集フローでも必ず親 id で届く（`finalize.variantIds.test.ts`）
 * ので、スロットのループ後にここを 1 回通せば通常追加・バリアント追加・keep リビルドの
 * 全経路を覆える。**keep リビルドの後は手動修正も捨てて計算し直す**（`persistDiffGroups` の
 * `computed` が `diffGroupsEditedAt` を null に戻す。ファイルが差し替わると (fileIndex, entryIndex)
 * の指す絵が変わり、人が直した行の意味が保てないため）。
 *
 * 画像系（manga / cg / image）のメンバーを 1 つも持たない家族は触らない（動画・音声の
 * 作品に「0 組」の版を立てても意味が無く、一括走査の母集団も同じ条件で外している）。
 *
 * **失敗しても finalize は成功させる。** 差分グループは閲覧の補助で、作品の登録とは独立。
 * 取れなかったぶんは一括処理ページの走査で追いかけられる。
 */
export async function computeDiffGroupsAfterFinalize(
  db: PrismaClient,
  dataDir: string,
  contentId: number,
  writeProgress: (step: StepCode) => void,
  deps: ComputeDiffGroupsAfterFinalizeDeps = {}
): Promise<void> {
  try {
    const family = await resolveFamily(db, contentId);
    if (!family) return;
    const hasImageMember = family.members.some(
      (m) => isViewableContentType(m.contentTypeId) && m.path !== null
    );
    if (!hasImageMember) return;

    writeProgress('diff_grouping');
    const compute = deps.compute ?? computeAndPersistDiffGroups;
    const result = await compute(db, dataDir, family.rootId);
    if (result) {
      logger.info('finalize', 'diff groups computed', {
        rootId: family.rootId,
        groups: result.groups.length,
        pageCount: result.pageCount,
        truncated: result.truncated
      });
    }
  } catch (err) {
    logger.warn('finalize', 'computeDiffGroups failed', { contentId, err });
  }
}
