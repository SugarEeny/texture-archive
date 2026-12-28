import type {
  ContentKind,
  KindChangeBody,
  KindChangeResponse
} from '../../../routes/contents/kindChangeTypes';
import { HttpError } from '../../HttpError';
import { resolveCreator } from '../../entityResolver';
import { isContentProcessing } from '../../isContentProcessing';
import { mapPrismaError } from '../../prismaErrorHandler';
import type { Prisma, PrismaClient } from '../../prismaClient';
import { invalidateStatsCache } from '../../stats/statsCache';
import { addAuthorAssignmentIfMissing } from '../../syncAssignments';
import { hasOwnerRef, resolvePurchaseOwner } from '../purchaseOwner';
import { planKindChange, type KindChangePlan } from './kindChangePlan';

/**
 * 作品の種類（購入 / サブスク / SNS）を付け替える。
 * tx の前（書き込み無し）: 読み込み → 処理中 409 → planKindChange で状態とサイトを検証。
 * 1 つの $transaction の中: 詳細行 3 表を消す → 持ち主 / 作者の解決 → プランが作者のものか →
 * 新しい詳細行 → 価格記録の期限 / プランを外す → サイトを変える → 作者を著者クレジットへ。
 * ファイル（Content.path）・accessedAt は動かさない。
 */
const DUPLICATE_EXTERNAL_ID_MESSAGE = '同じプラットフォームに同じ作品IDの作品が既にあります';

function currentKindOf(c: {
  contentPurchase: unknown;
  contentSubscription: unknown;
  contentSocialMedia: unknown;
}): ContentKind | null {
  if (c.contentPurchase) return 'purchase';
  if (c.contentSubscription) return 'subscription';
  if (c.contentSocialMedia) return 'social_media';
  return null;
}

/** 新しい詳細行を作り、作者がいればその id を返す */
async function writeDetail(
  tx: Prisma.TransactionClient,
  id: number,
  body: KindChangeBody
): Promise<number | null> {
  if (body.to === 'purchase') {
    const owner = await resolvePurchaseOwner(body.owner, tx);
    await tx.contentPurchase.create({ data: { contentId: id, ...owner } });
    return owner.authorId;
  }
  if (!hasOwnerRef(body.author)) throw new HttpError(400, '作者を入れてください');
  const authorId = await resolveCreator(body.author, tx);
  if (authorId === null) throw new HttpError(400, '作者を入れてください');
  if (body.to === 'social_media') {
    await tx.contentSocialMedia.create({ data: { contentId: id, authorId } });
    return authorId;
  }
  const planId = body.planId ?? null;
  if (planId !== null) {
    const plan = await tx.subscriptionPlan.findUnique({
      where: { id: planId },
      select: { authorId: true }
    });
    if (!plan) throw new HttpError(400, 'プランが見つかりません');
    if (plan.authorId !== authorId) {
      const author = await tx.creator.findUnique({ where: { id: authorId } });
      throw new HttpError(400, `プランは作者「${author?.name ?? ''}」のものを選んでください`);
    }
  }
  await tx.contentSubscription.create({ data: { contentId: id, authorId, planId } });
  return authorId;
}

async function writeAll(
  tx: Prisma.TransactionClient,
  id: number,
  body: KindChangeBody,
  plan: KindChangePlan
): Promise<void> {
  // 失敗は tx ごと戻るので、古い詳細行を先に消してよい
  await tx.contentPurchase.deleteMany({ where: { contentId: id } });
  await tx.contentSubscription.deleteMany({ where: { contentId: id } });
  await tx.contentSocialMedia.deleteMany({ where: { contentId: id } });
  const authorId = await writeDetail(tx, id, body);
  if (plan.clearPriceRecordFields) {
    await tx.priceRecord.updateMany({
      where: { contentId: id },
      data: { expiresAt: null, subscriptionPlanId: null }
    });
  }
  if (plan.platformChanged) {
    try {
      await tx.content.update({ where: { id }, data: { platformId: plan.platformId } });
    } catch (e) {
      mapPrismaError(e, { duplicate: DUPLICATE_EXTERNAL_ID_MESSAGE });
    }
  }
  if (authorId !== null) await addAuthorAssignmentIfMissing(id, authorId, tx);
}

export async function applyKindChange(
  db: PrismaClient,
  dataDir: string,
  id: number,
  body: KindChangeBody
): Promise<KindChangeResponse> {
  const content = await db.content.findUnique({
    where: { id },
    select: {
      parentContentId: true,
      deletedAt: true,
      platformId: true,
      contentPurchase: { select: { contentId: true } },
      contentSubscription: { select: { contentId: true } },
      contentSocialMedia: { select: { contentId: true } }
    }
  });
  if (!content) throw new HttpError(404, '作品が見つかりません');
  if (await isContentProcessing(dataDir, id)) {
    throw new HttpError(409, '作品がアップロード中です。完了するまで編集できません。');
  }

  const targetPlatformId = body.platformId === undefined ? content.platformId : body.platformId;
  const platform =
    targetPlatformId === null
      ? null
      : await db.platform.findUnique({
          where: { id: targetPlatformId },
          select: { id: true, name: true, type: true }
        });
  const plan = planKindChange({
    content: { ...content, currentKind: currentKindOf(content) },
    to: body.to,
    platformIdInput: body.platformId,
    platform: platform && { ...platform, type: platform.type as ContentKind }
  });

  await db.$transaction((tx) => writeAll(tx, id, body, plan));
  invalidateStatsCache();
  return { id, platformType: body.to };
}
