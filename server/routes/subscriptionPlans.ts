import express, { Router } from 'express';
import { rawImageBody } from '../helpers/rawImageBody';
import { Prisma } from '../helpers/prismaClient';
import type { PrismaClient } from '../helpers/prismaClient';
import { asyncHandler } from '../helpers/asyncHandler';
import { HttpError } from '../helpers/HttpError';
import { mapPrismaError } from '../helpers/prismaErrorHandler';
import { loadSubscriptionPlanPlatformIds } from '../helpers/subscriptionPlanPlatforms';
import {
  canSeeMoney,
  parsePlanDescriptionInput,
  parsePlanFeeInput,
  planMoneyArgs,
  toPlanDto,
  type PlanFeeInput
} from '../helpers/subscriptionPlanDto';
import { removeEntityBanners, writeEntityBanner } from '../helpers/entityBanner';

/** バナーの保存先（data ディレクトリ直下の種別フォルダ。`data/subscription-plans/<id>/` はバナー専用） */
const BANNER_KIND = 'subscription-plans';

export function createSubscriptionPlansRouter(db: PrismaClient, dataDir: string) {
  const router = Router();

  /**
   * 本文の fee / currency を検証する。金額を見られない人が書けるのは不自然なので、
   * 指定があれば 403（無視すると「保存できたのに出てこない」になる）
   */
  const readFeeInput = (req: express.Request): PlanFeeInput => {
    const input = parsePlanFeeInput(req.body ?? {});
    if (Object.keys(input).length > 0 && !canSeeMoney(req)) {
      throw new HttpError(403, 'プランの月額を変更する権限がありません');
    }
    return input;
  };

  /** URL の :id を整数として読み、プランが在ることを確かめる（整数でない / 無い場合は 404） */
  const requirePlan = async (rawId: string | string[]) => {
    const id = Number(rawId);
    const plan = Number.isInteger(id)
      ? await db.subscriptionPlan.findUnique({ where: { id } })
      : null;
    if (!plan) {
      throw new HttpError(404, 'プランが見つかりません');
    }
    return plan;
  };

  router.get(
    '/subscription-plans',
    asyncHandler(async (req, res) => {
      const { authorId, authorName, includeArchived } = req.query;
      const money = canSeeMoney(req);
      const where: Prisma.SubscriptionPlanWhereInput =
        includeArchived === 'true' ? {} : { archivedAt: null };

      // authorId を優先する。authorName は同名別人を引き当てるため（実データに存在）、
      // id が来ている限り name には落とさない
      if (authorId) {
        // 素通しすると NaN / 小数が Prisma まで届き、400 相当の入力が 500 になる
        const parsed = Number(authorId);
        if (!Number.isInteger(parsed)) {
          throw new HttpError(400, 'authorId は整数で指定してください');
        }
        where.authorId = parsed;
      } else if (authorName) {
        const creator = await db.creator.findFirst({ where: { name: String(authorName) } });
        if (creator) {
          where.authorId = creator.id;
        }
      }

      // 母集団は usageCount（_count.subscriptions、無条件）と揃える
      const [plans, platformIdsByPlan] = await Promise.all([
        db.subscriptionPlan.findMany({
          where,
          ...planMoneyArgs(money),
          orderBy: { tier: 'asc' },
          include: { _count: { select: { subscriptions: true } } }
        }),
        loadSubscriptionPlanPlatformIds(db)
      ]);
      res.json(
        plans.map(({ _count, ...p }) => ({
          ...toPlanDto(p, money),
          usageCount: _count.subscriptions,
          platformIds: platformIdsByPlan.get(p.id) ?? []
        }))
      );
    })
  );

  router.post(
    '/subscription-plans',
    asyncHandler(async (req, res) => {
      const { name, tier, authorName, authorId } = req.body;
      if (!name || tier == null) {
        throw new HttpError(400, 'name と tier は必須です');
      }
      const feeInput = readFeeInput(req);
      const description = parsePlanDescriptionInput(req.body);
      const money = canSeeMoney(req);
      let resolvedAuthorId: number | null = null;
      if (authorId != null) {
        resolvedAuthorId = Number(authorId);
      } else if (authorName) {
        const creator = await db.creator.findFirst({ where: { name: String(authorName) } });
        resolvedAuthorId = creator?.id ?? null;
      }
      if (resolvedAuthorId == null) {
        throw new HttpError(400, 'authorId または authorName は必須です');
      }
      // 名前は NFC 完全一致で引いてから作る（entityResolver.findOrCreateByName と同型）。
      // 大小は畳まない — @@unique([authorId, name]) は COLLATE NOCASE を持たないので
      // 'Premium' と 'premium' は別プランであり、Series.title / Publisher.name と同じ規約。
      const normalizedName = String(name).trim().normalize('NFC');
      const existing = await db.subscriptionPlan.findFirst({
        where: { authorId: resolvedAuthorId, name: normalizedName },
        ...planMoneyArgs(money)
      });
      // 既存があれば 200 でその行を返す（409 にしない）。呼び出し側は作品保存の前段で
      // 呼ぶため、ここで失敗させると「プランは既にあるのに作品が保存できない」になる
      if (existing) {
        res.json(toPlanDto(existing, money));
        return;
      }
      const plan = await db.subscriptionPlan.create({
        data: {
          name: normalizedName,
          tier: Number(tier),
          authorId: resolvedAuthorId,
          ...feeInput,
          ...(description !== undefined && { description })
        },
        ...planMoneyArgs(money)
      });
      res.status(201).json(toPlanDto(plan, money));
    })
  );

  router.put(
    '/subscription-plans/:id',
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      const { name, tier, authorId } = req.body;
      const feeInput = readFeeInput(req);
      const description = parsePlanDescriptionInput(req.body);
      const money = canSeeMoney(req);
      try {
        const data: Prisma.SubscriptionPlanUpdateInput = {};
        if (name !== undefined) data.name = name;
        if (tier !== undefined) data.tier = Number(tier);
        if (authorId !== undefined) data.author = { connect: { id: Number(authorId) } };
        Object.assign(data, feeInput);
        if (description !== undefined) data.description = description;
        const plan = await db.subscriptionPlan.update({
          where: { id },
          data,
          ...planMoneyArgs(money)
        });
        res.json(toPlanDto(plan, money));
      } catch (e) {
        mapPrismaError(e, { notFound: 'プランが見つかりません' });
      }
    })
  );

  router.delete(
    '/subscription-plans/:id',
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      try {
        // 契約（SubscriptionContract）も作品と同じく onDelete: Restrict でプランを掴む。
        // 数えずに delete まで進むと P2003 の一般メッセージになり、
        // 「作品を全部外したのに消せない」と誤誘導する
        const plan = await db.subscriptionPlan.findUnique({
          where: { id },
          include: { _count: { select: { subscriptions: true, contracts: true } } }
        });
        if (!plan) {
          throw new HttpError(404, 'プランが見つかりません');
        }
        const { subscriptions: usageCount, contracts: contractCount } = plan._count;
        if (usageCount > 0 || contractCount > 0) {
          const used = [
            usageCount > 0 ? `作品 ${usageCount}件` : null,
            contractCount > 0 ? `契約 ${contractCount}件` : null
          ]
            .filter((s) => s !== null)
            .join(' / ');
          throw new HttpError(409, `${used} で使用中のため削除できません`, {
            usageCount,
            contractCount
          });
        }
        await db.subscriptionPlan.delete({ where: { id } });
        // 行が消えた後に掃除する（消せなくても投げない。孤児ファイルが残るだけで API は成功させる）
        await removeEntityBanners(dataDir, BANNER_KIND, id);
        res.json({ success: true });
      } catch (e) {
        mapPrismaError(e, { fkConflict: '使用中のため削除できません' });
      }
    })
  );

  router.post(
    '/subscription-plans/:id/banner',
    rawImageBody(),
    asyncHandler(async (req, res) => {
      const { id } = await requirePlan(req.params.id);
      // 順序が要: 新ファイルを書く → DB を更新する → 古いファイルを消す。
      // 先に古い方を消すと、DB 更新に失敗したとき DB が消えたファイルを指してしまう
      const bannerPath = await writeEntityBanner(dataDir, BANNER_KIND, id, req.body as Buffer);
      const money = canSeeMoney(req);
      const plan = await db.subscriptionPlan.update({
        where: { id },
        data: { bannerPath },
        ...planMoneyArgs(money)
      });
      await removeEntityBanners(dataDir, BANNER_KIND, id, { keep: bannerPath });
      res.json(toPlanDto(plan, money));
    })
  );

  router.delete(
    '/subscription-plans/:id/banner',
    asyncHandler(async (req, res) => {
      const { id } = await requirePlan(req.params.id);
      // 未設定でも同じ結果になる（冪等）。ディレクトリはバナー専用なので丸ごと消してよい
      const money = canSeeMoney(req);
      const plan = await db.subscriptionPlan.update({
        where: { id },
        data: { bannerPath: null },
        ...planMoneyArgs(money)
      });
      await removeEntityBanners(dataDir, BANNER_KIND, id);
      res.json(toPlanDto(plan, money));
    })
  );

  router.patch(
    '/subscription-plans/:id/archive',
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      const plan = await db.subscriptionPlan.findUnique({ where: { id } });
      if (!plan) {
        throw new HttpError(404, 'プランが見つかりません');
      }
      const archivedAt = plan.archivedAt ? null : new Date();
      await db.subscriptionPlan.update({ where: { id }, data: { archivedAt } });
      res.json({ success: true });
    })
  );

  return router;
}
