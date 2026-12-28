import type { PrismaClient } from '../../prismaClient';
import { Prisma } from '../../prismaClient';
import { removeEntityBanners, writeEntityBanner } from '../../entityBanner';
import { logger } from '../../logger';

/**
 * バナー画像を**結んだプランへだけ**書く低レベルの書き手（`docs/inbox-extension.md` §18）。
 * 画像の出どころは受け皿の保存先（`planImageStore.ts`）で、呼ぶのは `syncPlanBanners.ts`。
 * 結んでいない行の画像も受け皿に残り、結んだ時点で写される。
 *
 * - 画像の sha256 が行の `bannerSourceHash` と同じなら書かない（人が付け替えたバナーを残す）。
 * - 画像の無いプランが届いても既存のバナーは消さない（呼び出し側が target に入れない）。
 * - 書き込みの失敗は投函の失敗にしない。`failed` に数え、ハッシュは更新しない（次回やり直し）。
 * - 書く直前にプランが消えていたら（P2025）握りつぶす。書いた実体は掃除する。
 */

/** 保存先の種別フォルダ（プランの画面からのバナーと同じ場所） */
export const PLAN_BANNER_KIND = 'subscription-plans';

const LOG_MOD = 'inbox/planBanners';

export interface BannerTarget {
  rowId: number;
  /** 結んだプラン */
  planId: number;
  /** 行に記録済みの、最後に書いた画像の sha256 */
  bannerSourceHash: string | null;
  bytes: Buffer;
  sha256: string;
}

export interface BannerResult {
  written: number;
  failed: number;
}

function isRecordNotFound(err: unknown): boolean {
  return err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025';
}

export async function writePlanBanners(
  db: PrismaClient,
  dataDir: string,
  targets: readonly BannerTarget[]
): Promise<BannerResult> {
  const result: BannerResult = { written: 0, failed: 0 };
  // 1 枚ごとにディスクと DB を書くので直列にする（50 枚まで。失敗を 1 枚ずつ数える）
  for (const t of targets) {
    if (t.bannerSourceHash === t.sha256) continue;
    try {
      const bannerPath = await writeEntityBanner(dataDir, PLAN_BANNER_KIND, t.planId, t.bytes);
      try {
        await db.$transaction([
          db.subscriptionPlan.update({ where: { id: t.planId }, data: { bannerPath } }),
          db.collectedPlan.update({ where: { id: t.rowId }, data: { bannerSourceHash: t.sha256 } })
        ]);
      } catch (err) {
        if (!isRecordNotFound(err)) throw err;
        // 書く直前にプラン（か行）が消えた。実体だけ残さない
        await removeEntityBanners(dataDir, PLAN_BANNER_KIND, t.planId);
        continue;
      }
      await removeEntityBanners(dataDir, PLAN_BANNER_KIND, t.planId, { keep: bannerPath });
      result.written += 1;
    } catch (err) {
      result.failed += 1;
      logger.warn(LOG_MOD, 'Failed to write a plan banner', {
        planId: t.planId,
        error: String(err)
      });
    }
  }
  return result;
}
