import type { PrismaClient } from '../../prismaClient';
import { HttpError } from '../../HttpError';
import { logger } from '../../logger';
import { validateCollectedThumbnail, type ValidatedThumbnail } from '../collectedThumbnail';
import { ensureInboxPlatform } from '../ensureInboxPlatform';
import { applyPlanReflection, type ReflectionSummary } from './applyPlanReflection';
import { diffCollectedPlans } from './diffCollectedPlans';
import type { BannerResult } from './planBanners';
import {
  planImageChanges,
  removePlanImageFile,
  removeStalePlanImages,
  savePlanImage,
  type SavedPlanImage
} from './planImageStore';
import type { PlansEnvelope } from './plansSchema';
import { syncPlanBanners } from './syncPlanBanners';

/**
 * 投函されたプラン一覧（`plansEnvelopeSchema` で検証済み）を受け皿（CollectedPlan）へ保存し、
 * 支払先 → クリエイターの対応が分かっていればプランマスタへ反映する（`docs/inbox-extension.md` §18）。
 *
 * 順序: **画像を全部先に検証**（1 枚でも駄目なら 400 で何も書かない）→ プラットフォーム解決 →
 * 画像を受け皿の置き場へ保存 → 1 トランザクションで受け皿の差分・画像列・反映 →
 * コミット後に古い画像を掃除し、結んだ行へバナーを写す（失敗しても投函は成功）。
 * 対応が無ければ受け皿に溜めて待つ（`creatorId: null`）。画像も受け皿に残し、結んだ時点で写す。
 * 画像の無いプランが届いても前の画像は残す。tx が失敗したら、行が指していない今回の保存ファイルを消す。
 */

const LOG_MOD = 'inbox/savePlans';

export interface SavePlansResult {
  received: number;
  created: number;
  updated: number;
  unchanged: number;
  gone: number;
  /** 対応するクリエイター。null なら対応が無いので受け皿で待つ */
  creatorId: number | null;
  plans: ReflectionSummary | null;
  banners: BannerResult;
  /** 解決したプラットフォームが仮登録のときだけ true（それ以外はキーごと出さない） */
  platformProvisional?: true;
}

/** 画像を全部検証する。どの plans[i] が悪いか分かるようにエラー文言へ添える */
function validateImages(envelope: PlansEnvelope): Map<string, ValidatedThumbnail> {
  const images = new Map<string, ValidatedThumbnail>();
  envelope.plans.forEach((plan, i) => {
    if (plan.image === undefined) return;
    try {
      images.set(plan.externalId, validateCollectedThumbnail(plan.image));
    } catch (err) {
      if (err instanceof HttpError) {
        throw new HttpError(400, `plans[${i}].image: ${err.message}`, {
          path: ['plans', i, 'image']
        });
      }
      throw err;
    }
  });
  return images;
}

export async function savePlans(
  db: PrismaClient,
  dataDir: string,
  envelope: PlansEnvelope
): Promise<SavePlansResult> {
  const images = validateImages(envelope);
  const platform = await ensureInboxPlatform(db, {
    name: envelope.platform,
    type: 'subscription',
    declaredType: envelope.platformType
  });
  const platformId = platform.id;
  const creatorExternalId = envelope.creator.externalId;
  const now = new Date();

  const saved: SavedPlanImage[] = [];
  for (const [planExternalId, image] of images) {
    const r = await savePlanImage(dataDir, platformId, creatorExternalId, planExternalId, image);
    saved.push({ planExternalId, ...r });
  }

  let committed: Awaited<ReturnType<typeof commit>>;
  try {
    committed = await commit(db, platformId, envelope, saved, now);
  } catch (err) {
    await removeUnreferenced(db, dataDir, saved);
    throw err;
  }
  const { diff, creatorId, plans, stale } = committed;

  // 古い画像の掃除の失敗は投函の失敗にしない（残るだけで害は無い）
  for (const s of stale) {
    const keep = saved.find((x) => x.planExternalId === s.planExternalId)?.path ?? null;
    try {
      await removeStalePlanImages(dataDir, platformId, creatorExternalId, s.planExternalId, keep);
    } catch (err) {
      logger.warn(LOG_MOD, 'Failed to clean up old plan images', { error: String(err) });
    }
  }

  const banners = await syncPlanBanners(db, dataDir, { platformId, creatorExternalId });
  return {
    received: envelope.plans.length,
    created: diff.counts.created,
    updated: diff.counts.updated,
    unchanged: diff.counts.unchanged,
    gone: diff.counts.gone,
    creatorId,
    plans,
    banners,
    ...(platform.provisional ? { platformProvisional: true as const } : {})
  };
}

/** 1 トランザクション: 受け皿の差分 + 画像列 + 反映 */
async function commit(
  db: PrismaClient,
  platformId: number,
  envelope: PlansEnvelope,
  saved: readonly SavedPlanImage[],
  now: Date
) {
  const creatorExternalId = envelope.creator.externalId;
  return db.$transaction(async (tx) => {
    const existingRows = await tx.collectedPlan.findMany({
      where: { platformId, creatorExternalId },
      select: {
        id: true,
        planExternalId: true,
        creatorName: true,
        name: true,
        fee: true,
        currency: true,
        description: true,
        adult: true,
        supporting: true,
        position: true,
        goneAt: true,
        imagePath: true,
        imageHash: true
      }
    });
    // Decimal を持ち回らない（比較・差分検知は number 同士で行う）
    const existing = existingRows.map((r) => ({ ...r, fee: r.fee.toNumber() }));
    const diff = diffCollectedPlans(existing, envelope.plans, envelope.creator.name, now);
    const { updates: imageUpdates, stale } = planImageChanges(existing, saved);
    const imageById = new Map(imageUpdates.map((u) => [u.planExternalId, u]));
    const rowIdByExt = new Map(existing.map((e) => [e.planExternalId, e.id]));

    for (const c of diff.creates) {
      const img = imageById.get(c.planExternalId);
      const image = img ? { imagePath: img.path, imageHash: img.sha256 } : {};
      await tx.collectedPlan.create({ data: { platformId, creatorExternalId, ...c, ...image } });
    }
    for (const u of diff.updates) {
      await tx.collectedPlan.update({ where: { id: u.id }, data: u.data });
    }
    for (const g of diff.markGone) {
      await tx.collectedPlan.update({ where: { id: g.id }, data: { goneAt: g.goneAt } });
    }
    if (diff.touchIds.length > 0) {
      await tx.collectedPlan.updateMany({
        where: { id: { in: diff.touchIds } },
        data: { lastSeenAt: now }
      });
    }
    // 既存の行の画像列。新しい行は create に載せた。unchanged の数は列の比較で決まるので変わらない
    for (const img of imageUpdates) {
      const id = rowIdByExt.get(img.planExternalId);
      if (id === undefined) continue;
      await tx.collectedPlan.update({
        where: { id },
        data: { imagePath: img.path, imageHash: img.sha256 }
      });
    }

    const mapping = await tx.collectedPayeeCreator.findUnique({
      where: { platformId_payeeExternalId: { platformId, payeeExternalId: creatorExternalId } },
      select: { creatorId: true }
    });
    const plans = mapping ? await applyPlanReflection(tx, mapping.creatorId) : null;
    return { diff, creatorId: mapping?.creatorId ?? null, plans, stale };
  });
}

/** tx が失敗したとき、今回書いたファイルのうち行が指していないものを消す（前の投函の分は残る） */
async function removeUnreferenced(
  db: PrismaClient,
  dataDir: string,
  saved: readonly SavedPlanImage[]
): Promise<void> {
  if (saved.length === 0) return;
  try {
    const referenced = await db.collectedPlan.findMany({
      where: { imagePath: { in: saved.map((s) => s.path) } },
      select: { imagePath: true }
    });
    const keep = new Set(referenced.map((r) => r.imagePath));
    for (const s of saved) {
      if (!keep.has(s.path)) await removePlanImageFile(dataDir, s.path);
    }
  } catch (err) {
    logger.warn(LOG_MOD, 'Failed to clean up images from a failed submission', {
      error: String(err)
    });
  }
}
