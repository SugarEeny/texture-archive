import { Router } from 'express';
import { rawImageBody } from '../helpers/rawImageBody';
import { Prisma } from '../helpers/prismaClient';
import type { PrismaClient } from '../helpers/prismaClient';
import { createCreatorCoverRouter } from './creatorCover';
import { saveEntityIcon } from '../helpers/entityIcon';
import {
  createCreatorCoverCleanup,
  createEntityIconCleanup
} from '../helpers/entityIcon/cleanupEntityIcons';
import { asyncHandler } from '../helpers/asyncHandler';
import { HttpError } from '../helpers/HttpError';
import { mapPrismaError } from '../helpers/prismaErrorHandler';
import {
  aggregateCreatorOverview,
  aggregateCreatorRoleBreakdown,
  type OverviewContent
} from '../helpers/entityOverview';
import { withMaturity } from '../helpers/contentScope';
import { requireScope } from '../middleware/accessScope';
import {
  loadCreatorLinks,
  parseLinkInputs,
  syncCreatorLinks,
  type LinkInput
} from '../helpers/entityLinks';
import { parseNullableBoolean } from '../helpers/parseNullableBoolean';
import { parseAliasInput, assertAliasesExcludeOwnName } from '../helpers/entityAliases';

const ALIAS_SELECT = { aliases: { select: { name: true }, orderBy: { name: 'asc' as const } } };

// GET overview/profile が拾う一覧（一覧基準: バリアント子・削除済みを除外）で共通利用
const OVERVIEW_CONTENT_SELECT = {
  id: true,
  contentTypeId: true,
  thumbnailPath: true,
  maturityRatingId: true,
  contentCreatorAssignments: { select: { creatorId: true, creatorTypeId: true } },
  contentSubscription: { select: { authorId: true } },
  contentSocialMedia: { select: { authorId: true } },
  contentPurchase: { select: { authorId: true } }
} satisfies Prisma.ContentSelect;

function toOverviewContent(
  c: Prisma.ContentGetPayload<{ select: typeof OVERVIEW_CONTENT_SELECT }>
): OverviewContent {
  return {
    id: c.id,
    contentTypeId: c.contentTypeId,
    thumbnailUrl: c.thumbnailPath ? `/api/media/${c.id}/thumbnail` : null,
    maturityRatingId: c.maturityRatingId,
    creatorAssignments: c.contentCreatorAssignments,
    subscriptionAuthorId: c.contentSubscription?.authorId ?? null,
    socialMediaAuthorId: c.contentSocialMedia?.authorId ?? null,
    purchaseAuthorId: c.contentPurchase?.authorId ?? null
  };
}

export function createCreatorsRouter(db: PrismaClient, dataDir: string) {
  const router = Router();
  const cleanupIcons = createEntityIconCleanup(db, dataDir, 'creators');
  const cleanupCover = createCreatorCoverCleanup(db, dataDir);
  router.use(createCreatorCoverRouter(db, dataDir));

  /** links が null（＝リクエスト未指定）なら現状維持。配列なら全置換してから解決済みの形で返す */
  async function applyLinks(creatorId: number, inputs: LinkInput[] | null) {
    if (inputs) await syncCreatorLinks(db, creatorId, inputs);
    return (await loadCreatorLinks(db, [creatorId])).get(creatorId) ?? [];
  }

  router.get(
    '/creators',
    asyncHandler(async (_req, res) => {
      // 母集団は usageCount（下の _count 合算）と揃える: フィルタなしの全 assignment から集計する
      const [creators, roleGroups] = await Promise.all([
        db.creator.findMany({
          orderBy: { name: 'asc' },
          include: {
            _count: {
              select: {
                contentCreatorAssignments: true,
                contentSubscriptions: true,
                contentSocialMedias: true,
                contentPurchases: true
              }
            },
            ...ALIAS_SELECT
          }
        }),
        db.contentCreatorAssignment.groupBy({ by: ['creatorId', 'creatorTypeId'] })
      ]);
      const linksByCreator = await loadCreatorLinks(
        db,
        creators.map((c) => c.id)
      );
      const roleIdsByCreator = new Map<number, string[]>();
      for (const g of roleGroups) {
        const list = roleIdsByCreator.get(g.creatorId);
        if (list) list.push(g.creatorTypeId);
        else roleIdsByCreator.set(g.creatorId, [g.creatorTypeId]);
      }
      for (const list of roleIdsByCreator.values()) list.sort();
      res.json(
        creators.map(({ _count, aliases, ...c }) => ({
          ...c,
          usageCount:
            _count.contentCreatorAssignments +
            _count.contentSubscriptions +
            _count.contentSocialMedias +
            _count.contentPurchases,
          aliases: aliases.map((a) => a.name),
          links: linksByCreator.get(c.id) ?? [],
          roleIds: roleIdsByCreator.get(c.id) ?? []
        }))
      );
    })
  );

  // クリエイター一覧ページ用: 作品0件は除外し、代表サムネ・作品数を返す
  router.get(
    '/creators/overview',
    asyncHandler(async (req, res) => {
      const [creators, contents] = await Promise.all([
        db.creator.findMany({
          orderBy: { name: 'asc' },
          include: { aliases: { select: { name: true } } }
        }),
        db.content.findMany({
          where: withMaturity({ parentContentId: null, deletedAt: null }, requireScope(req)),
          orderBy: { id: 'desc' },
          select: OVERVIEW_CONTENT_SELECT
        })
      ]);

      const aggregate = aggregateCreatorOverview(contents.map(toOverviewContent));

      const result = creators.flatMap((c) => {
        const agg = aggregate.get(c.id);
        if (!agg) return [];
        return [
          {
            id: c.id,
            name: c.name,
            distinguishingText: c.distinguishingText,
            iconPath: c.iconPath,
            aliases: c.aliases.map((a) => a.name),
            contentCount: agg.contentCount,
            thumbnails: agg.thumbnails
          }
        ];
      });

      res.json(result);
    })
  );

  // クリエイター個別ページ用: 役割別内訳
  router.get(
    '/creators/:id/profile',
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      const [creator, contents, creatorTypes, linksByCreator] = await Promise.all([
        db.creator.findUnique({ where: { id }, include: ALIAS_SELECT }),
        db.content.findMany({
          where: withMaturity(
            {
              parentContentId: null,
              deletedAt: null,
              OR: [
                { contentCreatorAssignments: { some: { creatorId: id } } },
                { contentSubscription: { authorId: id } },
                { contentSocialMedia: { authorId: id } },
                { contentPurchase: { authorId: id } }
              ]
            },
            requireScope(req)
          ),
          select: OVERVIEW_CONTENT_SELECT
        }),
        db.creatorType.findMany(),
        loadCreatorLinks(db, [id])
      ]);
      if (!creator) {
        throw new HttpError(404, 'クリエイターが見つかりません');
      }

      const breakdown = aggregateCreatorRoleBreakdown(contents.map(toOverviewContent), id);
      const roleCounts = creatorTypes
        .map((t) => ({
          roleId: t.id,
          roleName: t.name,
          count: breakdown.roleCounts.get(t.id) ?? 0
        }))
        .filter((r) => r.count > 0);

      res.json({
        id: creator.id,
        name: creator.name,
        distinguishingText: creator.distinguishingText,
        iconPath: creator.iconPath,
        coverPath: creator.coverPath,
        adult: creator.adult,
        totalCount: breakdown.totalCount,
        roleCounts,
        aliases: creator.aliases.map((a) => a.name),
        links: linksByCreator.get(id) ?? []
      });
    })
  );

  router.post(
    '/creators',
    asyncHandler(async (req, res) => {
      const { name, distinguishingText, links, aliases } = req.body;
      // 未指定は未設定（null）として作る。不正値は作成前に 400
      const adult = parseNullableBoolean(req.body.adult, 'adult') ?? null;
      if (!name?.trim()) {
        throw new HttpError(400, 'name は必須です');
      }
      // 不正なリンク・別名で作成が中途半端に成立しないよう、作成前に検証する
      const linkInputs = links === undefined ? null : parseLinkInputs(links);
      const aliasNames = aliases === undefined ? [] : parseAliasInput(aliases);
      // ファイル名由来の NFD が混ざりうるため、書き込み時に NFC へ揃える（docs/lessons.md「Unicode 正規化」）
      const trimmedName = name.trim().normalize('NFC');
      const trimmedDt = distinguishingText?.trim() || null;
      // 自分の名前と同じ別名は禁止（他人の本名・別名との重複は許す。D2）
      assertAliasesExcludeOwnName(trimmedName, aliasNames);
      const existing = await db.creator.findFirst({
        where: { name: trimmedName, distinguishingText: trimmedDt }
      });
      if (existing) {
        throw new HttpError(409, '同名・同識別テキストのクリエイターが既に存在します');
      }
      try {
        const c = await db.creator.create({
          data: {
            name: trimmedName,
            distinguishingText: trimmedDt,
            adult,
            // ネストで作ることでクリエイターと別名が同一トランザクションに入る
            // （別々に書くと途中の失敗で「別名の無いクリエイター」が残りうる）
            aliases:
              aliasNames.length > 0 ? { create: aliasNames.map((n) => ({ name: n })) } : undefined
          }
        });
        res.status(201).json({
          ...c,
          usageCount: 0,
          roleIds: [],
          aliases: [...aliasNames].sort(),
          links: await applyLinks(c.id, linkInputs)
        });
      } catch (e) {
        mapPrismaError(e, { duplicate: '同名・同識別テキストのクリエイターが既に存在します' });
      }
    })
  );

  router.put(
    '/creators/:id',
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      // name / aliases の不変条件チェックに現在値が要るため、更新前に読む
      // （tags/crud.ts の PUT と同じ流儀）
      const existing = await db.creator.findUnique({ where: { id }, include: ALIAS_SELECT });
      if (!existing) {
        throw new HttpError(404, 'クリエイターが見つかりません');
      }

      const { name, distinguishingText, iconPath, links, aliases } = req.body;
      // links 未指定は「変更しない」。配列なら全置換する
      const linkInputs = links === undefined ? null : parseLinkInputs(links);
      // aliases 未指定は「現状維持」。空配列（= クリア）と区別するため null を使う
      const nextAliases = aliases === undefined ? null : parseAliasInput(aliases);
      // adult 未指定は現状維持。null は「未設定に戻す」
      const adult = parseNullableBoolean(req.body.adult, 'adult');

      // ファイル名由来の NFD が混ざりうるため、書き込み時に NFC へ揃える（docs/lessons.md「Unicode 正規化」）
      const nextName = name !== undefined ? name.normalize('NFC') : existing.name;
      // 自分の名前と同じ別名は禁止。name を同時に変える場合は変更後の名前と比較する（D2）
      const finalAliases = nextAliases ?? existing.aliases.map((a) => a.name);
      assertAliasesExcludeOwnName(nextName, finalAliases);

      try {
        const data: Prisma.CreatorUpdateInput = {};
        if (name !== undefined) data.name = nextName;
        if (distinguishingText !== undefined) data.distinguishingText = distinguishingText;
        if (iconPath !== undefined) data.iconPath = iconPath;
        if (adult !== undefined) data.adult = adult;

        // 本体更新と別名の置換は 1 tx に入れる（delete→create の間を読まれて
        // 別名だけ消えた状態を晒さないため）。aliases 未指定（現状維持）なら置換自体をしない
        const c = await db.$transaction(async (tx) => {
          const updated = await tx.creator.update({ where: { id }, data });
          if (nextAliases !== null) {
            await tx.creatorAlias.deleteMany({ where: { creatorId: id } });
            if (nextAliases.length > 0) {
              await tx.creatorAlias.createMany({
                data: nextAliases.map((n) => ({ creatorId: id, name: n }))
              });
            }
          }
          return updated;
        });

        // 「アイコンを外す」（null）は値を変えるだけなので、手放した画像をここで掃除する
        if (iconPath !== undefined && iconPath !== existing.iconPath) {
          await cleanupIcons(id, [existing.iconPath]);
        }

        res.json({
          ...c,
          aliases: [...finalAliases].sort(),
          links: await applyLinks(id, linkInputs)
        });
      } catch (e) {
        mapPrismaError(e, { notFound: 'クリエイターが見つかりません' });
      }
    })
  );

  router.post(
    '/creators/:id/icon',
    rawImageBody(),
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      const creator = await db.creator.findUnique({ where: { id } });
      if (!creator) {
        throw new HttpError(404, 'クリエイターが見つかりません');
      }
      // 順序が要: 新ファイルを書く → DB を更新する → 古いファイルを消す。
      // 先に古い方を消すと、DB 更新に失敗したとき DB が消えたファイルを指してしまう
      const iconPath = await saveEntityIcon(dataDir, 'creators', id, req.body as Buffer);
      await db.creator.update({ where: { id }, data: { iconPath } });
      // 前の画像は統合で引き継いだ別ディレクトリのものかもしれないので、手放した値として渡す
      await cleanupIcons(id, [creator.iconPath]);
      res.json({ success: true });
    })
  );

  router.delete(
    '/creators/:id',
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      try {
        const c = await db.creator.findUnique({
          where: { id },
          include: {
            _count: {
              select: {
                contentCreatorAssignments: true,
                contentSubscriptions: true,
                contentSocialMedias: true,
                contentPurchases: true
              }
            }
          }
        });
        if (!c) {
          throw new HttpError(404, 'クリエイターが見つかりません');
        }
        const usageCount =
          c._count.contentCreatorAssignments +
          c._count.contentSubscriptions +
          c._count.contentSocialMedias +
          c._count.contentPurchases;
        if (usageCount > 0) {
          throw new HttpError(409, '使用中のため削除できません', { usageCount });
        }
        await db.creator.delete({ where: { id } });
        // 行が消えた後に掃除する（どちらも失敗しても投げない。アイコンは統合で引き継いだ別ディレクトリの画像も対象）
        await Promise.all([cleanupCover(id, [c.coverPath]), cleanupIcons(id, [c.iconPath])]);
        res.json({ success: true });
      } catch (e) {
        mapPrismaError(e, { fkConflict: '使用中のため削除できません' });
      }
    })
  );

  return router;
}
