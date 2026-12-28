import { Router } from 'express';
import { rawImageBody } from '../helpers/rawImageBody';
import { Prisma } from '../helpers/prismaClient';
import type { PrismaClient } from '../helpers/prismaClient';
import { saveEntityIcon } from '../helpers/entityIcon';
import { createEntityIconCleanup } from '../helpers/entityIcon/cleanupEntityIcons';
import { asyncHandler } from '../helpers/asyncHandler';
import { HttpError } from '../helpers/HttpError';
import { mapPrismaError } from '../helpers/prismaErrorHandler';
import { aggregatePublisherOverview } from '../helpers/entityOverview';
import { withMaturity } from '../helpers/contentScope';
import { requireScope } from '../middleware/accessScope';
import {
  loadPublisherLinks,
  parseLinkInputs,
  syncPublisherLinks,
  type LinkInput
} from '../helpers/entityLinks';
import {
  parseAliasInput,
  assertAliasesExcludeOwnName,
  assertPublisherNameNotAliased,
  assertPublisherAliasesAvailable
} from '../helpers/entityAliases';

const NAME_READING_MAX = 200;

/**
 * 読みの入力。undefined = 触らない / null・空白だけ = 消す / 文字列は trim + NFC。
 * サイトの表記のまま持つので、カタカナ・ひらがなは揃えない（docs/inbox-extension.md §21）
 */
function parseNameReading(value: unknown): string | null | undefined {
  if (value === undefined || value === null) return value;
  if (typeof value !== 'string') throw new HttpError(400, 'nameReading は文字列で指定してください');
  const reading = value.trim().normalize('NFC');
  if (reading.length > NAME_READING_MAX) {
    throw new HttpError(400, `nameReading は ${NAME_READING_MAX} 文字以内で指定してください`);
  }
  return reading === '' ? null : reading;
}

const ALIAS_SELECT = { aliases: { select: { name: true }, orderBy: { name: 'asc' as const } } };

const OVERVIEW_CONTENT_SELECT = {
  id: true,
  contentTypeId: true,
  thumbnailPath: true,
  maturityRatingId: true,
  contentPurchase: { select: { publisherId: true } }
} satisfies Prisma.ContentSelect;

export function createPublishersRouter(db: PrismaClient, dataDir: string) {
  const router = Router();
  const cleanupIcons = createEntityIconCleanup(db, dataDir, 'publishers');

  /** links が null（＝リクエスト未指定）なら現状維持。配列なら全置換してから解決済みの形で返す */
  async function applyLinks(publisherId: number, inputs: LinkInput[] | null) {
    if (inputs) await syncPublisherLinks(db, publisherId, inputs);
    return (await loadPublisherLinks(db, [publisherId])).get(publisherId) ?? [];
  }

  router.get(
    '/publishers',
    asyncHandler(async (_req, res) => {
      const publishers = await db.publisher.findMany({
        orderBy: { name: 'asc' },
        include: { _count: { select: { contentPurchases: true } }, ...ALIAS_SELECT }
      });
      const linksByPublisher = await loadPublisherLinks(
        db,
        publishers.map((p) => p.id)
      );
      res.json(
        publishers.map(({ _count, aliases, ...p }) => ({
          ...p,
          usageCount: _count.contentPurchases,
          aliases: aliases.map((a) => a.name),
          links: linksByPublisher.get(p.id) ?? []
        }))
      );
    })
  );

  // パブリッシャー一覧ページ用: 作品0件は除外し、代表サムネ・作品数を返す
  router.get(
    '/publishers/overview',
    asyncHandler(async (req, res) => {
      const [publishers, contents] = await Promise.all([
        db.publisher.findMany({
          orderBy: { name: 'asc' },
          include: { aliases: { select: { name: true } } }
        }),
        db.content.findMany({
          where: withMaturity({ parentContentId: null, deletedAt: null }, requireScope(req)),
          orderBy: { id: 'desc' },
          select: OVERVIEW_CONTENT_SELECT
        })
      ]);

      const aggregate = aggregatePublisherOverview(
        contents.map((c) => ({
          id: c.id,
          contentTypeId: c.contentTypeId,
          thumbnailUrl: c.thumbnailPath ? `/api/media/${c.id}/thumbnail` : null,
          maturityRatingId: c.maturityRatingId,
          publisherId: c.contentPurchase?.publisherId ?? null
        }))
      );

      const result = publishers.flatMap((p) => {
        const agg = aggregate.get(p.id);
        if (!agg) return [];
        return [
          {
            id: p.id,
            name: p.name,
            nameReading: p.nameReading,
            iconPath: p.iconPath,
            aliases: p.aliases.map((a) => a.name),
            contentCount: agg.contentCount,
            thumbnails: agg.thumbnails
          }
        ];
      });

      res.json(result);
    })
  );

  // パブリッシャー個別ページ用
  router.get(
    '/publishers/:id/profile',
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      const [publisher, totalCount, linksByPublisher] = await Promise.all([
        db.publisher.findUnique({ where: { id }, include: ALIAS_SELECT }),
        db.content.count({
          where: withMaturity(
            { parentContentId: null, deletedAt: null, contentPurchase: { publisherId: id } },
            requireScope(req)
          )
        }),
        loadPublisherLinks(db, [id])
      ]);
      if (!publisher) {
        throw new HttpError(404, 'パブリッシャーが見つかりません');
      }

      res.json({
        id: publisher.id,
        name: publisher.name,
        iconPath: publisher.iconPath,
        totalCount,
        aliases: publisher.aliases.map((a) => a.name),
        links: linksByPublisher.get(id) ?? []
      });
    })
  );

  router.post(
    '/publishers',
    asyncHandler(async (req, res) => {
      const { name, iconPath, links, aliases } = req.body;
      if (!name?.trim()) {
        throw new HttpError(400, 'name は必須です');
      }
      const nameReading = parseNameReading(req.body.nameReading) ?? null;
      // 不正なリンク・別名で作成が中途半端に成立しないよう、作成前に検証する
      const linkInputs = links === undefined ? null : parseLinkInputs(links);
      const aliasNames = aliases === undefined ? [] : parseAliasInput(aliases);
      const trimmedName = name.trim().normalize('NFC');
      // 「本名と別名に同じ文字列を置かない」（自分自身 / 他レコードとも。実装計画 D2）
      assertAliasesExcludeOwnName(trimmedName, aliasNames);
      await assertPublisherNameNotAliased(db, trimmedName);
      await assertPublisherAliasesAvailable(db, aliasNames);
      try {
        const p = await db.publisher.create({
          data: {
            name: trimmedName,
            nameReading,
            iconPath: iconPath ?? null,
            // ネストで作ることでパブリッシャーと別名が同一トランザクションに入る
            aliases:
              aliasNames.length > 0 ? { create: aliasNames.map((n) => ({ name: n })) } : undefined
          }
        });
        res.status(201).json({
          ...p,
          aliases: [...aliasNames].sort(),
          links: await applyLinks(p.id, linkInputs)
        });
      } catch (e) {
        mapPrismaError(e, { duplicate: '同名のパブリッシャーが既に存在します' });
      }
    })
  );

  router.put(
    '/publishers/:id',
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      // name / aliases の不変条件チェックに現在値が要るため、更新前に読む
      const existing = await db.publisher.findUnique({ where: { id }, include: ALIAS_SELECT });
      if (!existing) {
        throw new HttpError(404, 'パブリッシャーが見つかりません');
      }

      const { name, iconPath, links, aliases } = req.body;
      const nameReading = parseNameReading(req.body.nameReading);
      // links 未指定は「変更しない」。配列なら全置換する
      const linkInputs = links === undefined ? null : parseLinkInputs(links);
      // aliases 未指定は「現状維持」。空配列（= クリア）と区別するため null を使う
      const nextAliases = aliases === undefined ? null : parseAliasInput(aliases);

      // ファイル名由来の NFD が混ざりうるため、書き込み時に NFC へ揃える（docs/lessons.md「Unicode 正規化」）
      const nextName = name !== undefined ? name.normalize('NFC') : existing.name;
      const finalAliases = nextAliases ?? existing.aliases.map((a) => a.name);
      // 「本名と別名に同じ文字列を置かない」（実装計画 D2）。自分自身との比較は
      // 「置き換え後の別名リスト」で判定し、他レコードとの比較は selfId で自分を除いて
      // 判定する（改名しつつ旧名を別名へ落とす更新を1リクエストで通すため。D5）
      assertAliasesExcludeOwnName(nextName, finalAliases);
      if (nextName !== existing.name) {
        await assertPublisherNameNotAliased(db, nextName, id);
      }
      if (nextAliases !== null) {
        await assertPublisherAliasesAvailable(db, nextAliases, id);
      }

      try {
        const data: Prisma.PublisherUpdateInput = {};
        if (name !== undefined) data.name = nextName;
        if (iconPath !== undefined) data.iconPath = iconPath;
        if (nameReading !== undefined) data.nameReading = nameReading;

        // 本体更新と別名の置換は 1 tx に入れる（delete→create の間を読まれて
        // 別名だけ消えた状態を晒さないため）。aliases 未指定（現状維持）なら置換自体をしない
        const p = await db.$transaction(async (tx) => {
          const updated = await tx.publisher.update({ where: { id }, data });
          if (nextAliases !== null) {
            await tx.publisherAlias.deleteMany({ where: { publisherId: id } });
            if (nextAliases.length > 0) {
              await tx.publisherAlias.createMany({
                data: nextAliases.map((n) => ({ publisherId: id, name: n }))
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
          ...p,
          aliases: [...finalAliases].sort(),
          links: await applyLinks(id, linkInputs)
        });
      } catch (e) {
        mapPrismaError(e, { notFound: 'パブリッシャーが見つかりません' });
      }
    })
  );

  router.post(
    '/publishers/:id/icon',
    rawImageBody(),
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      const publisher = await db.publisher.findUnique({ where: { id } });
      if (!publisher) {
        throw new HttpError(404, 'パブリッシャーが見つかりません');
      }
      // 順序が要: 新ファイルを書く → DB を更新する → 古いファイルを消す。
      // 先に古い方を消すと、DB 更新に失敗したとき DB が消えたファイルを指してしまう
      const iconPath = await saveEntityIcon(dataDir, 'publishers', id, req.body as Buffer);
      await db.publisher.update({ where: { id }, data: { iconPath } });
      // 前の画像は統合で引き継いだ別ディレクトリのものかもしれないので、手放した値として渡す
      await cleanupIcons(id, [publisher.iconPath]);
      res.json({ success: true });
    })
  );

  router.delete(
    '/publishers/:id',
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      try {
        const p = await db.publisher.findUnique({
          where: { id },
          include: { _count: { select: { contentPurchases: true } } }
        });
        if (!p) {
          throw new HttpError(404, 'パブリッシャーが見つかりません');
        }
        if (p._count.contentPurchases > 0) {
          throw new HttpError(409, '使用中のため削除できません', {
            usageCount: p._count.contentPurchases
          });
        }
        await db.publisher.delete({ where: { id } });
        // 行が消えた後に掃除する（統合で引き継いだ別ディレクトリの画像も対象。失敗しても投げない）
        await cleanupIcons(id, [p.iconPath]);
        res.json({ success: true });
      } catch (e) {
        mapPrismaError(e, { fkConflict: '使用中のため削除できません' });
      }
    })
  );

  return router;
}
