import type { PrismaClient } from '../../prismaClient';
import { logger } from '../../logger';
import { writePlanBanners, type BannerResult, type BannerTarget } from './planBanners';
import { readPlanImage } from './planImageStore';

/**
 * 結んだプランへ、受け皿に残した画像（`CollectedPlan.imagePath`）をバナーとして写す（`docs/inbox-extension.md` §18）。
 *
 * 対象 = 結んだ行（planId あり）で画像があり、`imageHash !== bannerSourceHash` のもの。
 * 書き込み自体は `writePlanBanners` に任せる（失敗は `failed` に数えて投函・確定は失敗にしない）。
 * 呼ぶのは「結んだ直後」（投函 / 決済の確定 / 対応の記憶 / プランの確定口）。
 *
 * imageHash の比較はメモリで行う（Prisma の NOT は NULL 行を落とすため）。
 */

const LOG_MOD = 'inbox/syncPlanBanners';

export type PlanBannerScope =
  | { platformId: number; creatorExternalId: string }
  /** 結んだプランの作者（`SubscriptionPlan.authorId`）で絞る */
  | { creatorId: number };

export async function syncPlanBanners(
  db: PrismaClient,
  dataDir: string,
  scope: PlanBannerScope
): Promise<BannerResult> {
  const rows = await db.collectedPlan.findMany({
    where:
      'creatorId' in scope
        ? { planId: { not: null }, plan: { authorId: scope.creatorId } }
        : {
            platformId: scope.platformId,
            creatorExternalId: scope.creatorExternalId,
            planId: { not: null }
          },
    select: { id: true, planId: true, imagePath: true, imageHash: true, bannerSourceHash: true }
  });

  const targets: BannerTarget[] = [];
  let missing = 0;
  for (const r of rows) {
    if (r.planId === null || r.imagePath === null || r.imageHash === null) continue;
    if (r.imageHash === r.bannerSourceHash) continue;
    const bytes = await readPlanImage(dataDir, r.imagePath);
    if (!bytes) {
      missing += 1;
      logger.warn(LOG_MOD, 'Failed to read an inbox image', { rowId: r.id });
      continue;
    }
    targets.push({
      rowId: r.id,
      planId: r.planId,
      bannerSourceHash: r.bannerSourceHash,
      bytes,
      sha256: r.imageHash
    });
  }
  const result = await writePlanBanners(db, dataDir, targets);
  // 実体が無い行は書けなかったものとして数える（次回やり直し）
  return { written: result.written, failed: result.failed + missing };
}
