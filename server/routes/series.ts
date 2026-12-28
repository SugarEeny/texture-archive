import { Router } from 'express';
import { Prisma } from '../helpers/prismaClient';
import type { PrismaClient } from '../helpers/prismaClient';
import { asyncHandler } from '../helpers/asyncHandler';
import { HttpError } from '../helpers/HttpError';
import { mapPrismaError } from '../helpers/prismaErrorHandler';
import {
  aggregateSeriesOverview,
  aggregateSeriesUsage,
  toCountsResponse
} from '../helpers/entityOverview';
import { withMaturity } from '../helpers/contentScope';
import { buildProgressFilter } from '../helpers/filterBuilder';
import { requireUserId } from '../helpers/requestUser';
import { resolveContentCreatorIds } from '../helpers/contentCreators';
import { aggregateSeriesCredits, type SeriesCredit } from '../helpers/seriesProfile';
import { requireScope } from '../middleware/accessScope';
import {
  parseAliasInput,
  assertAliasesExcludeOwnName,
  assertSeriesNameNotAliased,
  assertSeriesAliasesAvailable
} from '../helpers/entityAliases';

const ALIAS_SELECT = { aliases: { select: { name: true }, orderBy: { name: 'asc' as const } } };

// シリーズは publisher と違い Content 直下の外部キーのためリレーションを辿らずに済む
const OVERVIEW_CONTENT_SELECT = {
  id: true,
  contentTypeId: true,
  thumbnailPath: true,
  maturityRatingId: true,
  seriesId: true,
  volNumber: true
} satisfies Prisma.ContentSelect;

// 候補サジェストは代表サムネを巻数で選ぶため volNumber も要る（overview は最新順で並べるので不要）
const SUGGESTION_CONTENT_SELECT = {
  id: true,
  contentTypeId: true,
  seriesId: true,
  volNumber: true,
  thumbnailPath: true
} satisfies Prisma.ContentSelect;

// プロフィールは 1 巻のサムネと作者チップの集計に必要な列だけ読む
const PROFILE_CONTENT_SELECT = {
  id: true,
  contentTypeId: true,
  volNumber: true,
  thumbnailPath: true,
  contentCreatorAssignments: { select: { creatorId: true, creatorTypeId: true } },
  contentSubscription: { select: { authorId: true } },
  contentSocialMedia: { select: { authorId: true } },
  contentPurchase: { select: { publisherId: true, authorId: true } }
} satisfies Prisma.ContentSelect;

/** 集計に出てくる id だけ名前を引いて見出し用のクレジットにする */
async function loadSeriesCredits(
  db: PrismaClient,
  contents: Prisma.ContentGetPayload<{ select: typeof PROFILE_CONTENT_SELECT }>[]
): Promise<SeriesCredit[]> {
  const rows = contents.map((c) => ({
    creatorAssignments: c.contentCreatorAssignments,
    subscriptionAuthorId: c.contentSubscription?.authorId ?? null,
    socialMediaAuthorId: c.contentSocialMedia?.authorId ?? null,
    purchaseAuthorId: c.contentPurchase?.authorId ?? null,
    publisherId: c.contentPurchase?.publisherId ?? null
  }));
  const creatorIds = new Set<number>();
  const publisherIds = new Set<number>();
  for (const r of rows) {
    for (const cid of resolveContentCreatorIds(r)) creatorIds.add(cid);
    if (r.publisherId != null) publisherIds.add(r.publisherId);
  }
  const [creators, publishers, types] = await Promise.all([
    db.creator.findMany({
      where: { id: { in: [...creatorIds] } },
      select: { id: true, name: true }
    }),
    db.publisher.findMany({
      where: { id: { in: [...publisherIds] } },
      select: { id: true, name: true }
    }),
    db.creatorType.findMany({ select: { id: true, name: true } })
  ]);
  return aggregateSeriesCredits(rows, {
    creators: new Map(creators.map((x) => [x.id, x.name])),
    publishers: new Map(publishers.map((x) => [x.id, x.name])),
    roles: new Map(types.map((x) => [x.id, x.name]))
  });
}

export function createSeriesRouter(db: PrismaClient) {
  const router = Router();

  router.get(
    '/series',
    asyncHandler(async (_req, res) => {
      const series = await db.series.findMany({
        orderBy: { title: 'asc' },
        include: {
          _count: { select: { contents: true } },
          ...ALIAS_SELECT
        }
      });
      res.json(
        series.map(({ _count, aliases, ...s }) => ({
          ...s,
          usageCount: _count.contents,
          aliases: aliases.map((a) => a.name)
        }))
      );
    })
  );

  // シリーズ一覧ページ用: 作品0件は除外し、代表サムネ・作品数を返す。
  // 一覧の共通部品（src/components/people/）が name を期待するため title を name として返す
  router.get(
    '/series/overview',
    asyncHandler(async (req, res) => {
      const [series, contents] = await Promise.all([
        db.series.findMany({
          orderBy: { title: 'asc' },
          include: { aliases: { select: { name: true } } }
        }),
        db.content.findMany({
          where: withMaturity({ parentContentId: null, deletedAt: null }, requireScope(req)),
          orderBy: { id: 'desc' },
          select: OVERVIEW_CONTENT_SELECT
        })
      ]);

      const thumbnailUrlOf = (c: { id: number; thumbnailPath: string | null }) =>
        c.thumbnailPath ? `/api/media/${c.id}/thumbnail` : null;
      const aggregate = aggregateSeriesOverview(
        contents.map((c) => ({
          id: c.id,
          contentTypeId: c.contentTypeId,
          thumbnailUrl: thumbnailUrlOf(c),
          maturityRatingId: c.maturityRatingId,
          seriesId: c.seriesId
        }))
      );
      // 1 巻（巻数最小・同値は id 最小）のサムネは候補サジェストの代表サムネと同じ規則を再利用する
      const usage = aggregateSeriesUsage(
        contents.map((c) => ({
          id: c.id,
          contentTypeId: c.contentTypeId,
          seriesId: c.seriesId,
          volNumber: c.volNumber,
          thumbnailUrl: thumbnailUrlOf(c)
        }))
      );

      const result = series.flatMap((s) => {
        const agg = aggregate.get(s.id);
        if (!agg) return [];
        return [
          {
            id: s.id,
            name: s.title,
            aliases: s.aliases.map((a) => a.name),
            contentCount: agg.contentCount,
            thumbnails: agg.thumbnails,
            imageUrl: usage.get(s.id)?.representativeThumbnailUrl ?? null
          }
        ];
      });

      res.json(result);
    })
  );

  /**
   * 作品登録フォームのシリーズ入力の候補ランキング用データ。
   *
   * overview との違いは people-suggestions と同じ2点:
   *   - **作品0件のシリーズも返す**（マスタで作った直後のシリーズを候補から落とさないため）
   *   - **並び順を決めない** — 入力文字列との一致度と使用件数を見てクライアント側の
   *     純粋関数が並べ替える。ここでの title 昇順は結果を安定させるためだけのもの
   *
   * where は people-suggestions とも /series/overview とも**同一**にする。
   * ここがずれると候補の件数バッジと一覧のサムネ枚数が食い違う。
   */
  router.get(
    '/series-suggestions',
    asyncHandler(async (req, res) => {
      const [series, contents] = await Promise.all([
        db.series.findMany({ orderBy: { title: 'asc' }, include: ALIAS_SELECT }),
        db.content.findMany({
          // 母集合の条件は people-suggestions / /series/overview と同一に保つ。
          // seriesId: { not: null } は集計側が捨てる行を DB で先に落とすだけで件数を変えない
          where: withMaturity(
            { parentContentId: null, deletedAt: null, seriesId: { not: null } },
            requireScope(req)
          ),
          select: SUGGESTION_CONTENT_SELECT
        })
      ]);

      const usage = aggregateSeriesUsage(
        contents.map((c) => ({
          id: c.id,
          contentTypeId: c.contentTypeId,
          seriesId: c.seriesId,
          volNumber: c.volNumber,
          thumbnailUrl: c.thumbnailPath ? `/api/media/${c.id}/thumbnail` : null
        }))
      );

      res.json(
        series.map((s) => {
          const counts = usage.get(s.id);
          return {
            id: s.id,
            name: s.title,
            // シリーズは title が @unique なので同名を見分ける情報が要らない
            distinguishingText: null,
            // Series はアイコンの概念を持たない。絵は所属作品の代表サムネで賄う
            iconPath: null,
            imageUrl: counts?.representativeThumbnailUrl ?? null,
            aliases: s.aliases.map((a) => a.name),
            ...toCountsResponse(counts)
          };
        })
      );
    })
  );

  // シリーズ個別ページ用
  router.get(
    '/series/:id/profile',
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      // totalCount と同じ母集団（スコープ内・親作品のみ）。finishedCount はこれに読了を AND する
      const scope = requireScope(req);
      const memberWhere = { parentContentId: null, deletedAt: null, seriesId: id };
      const [series, contents, finishedCount] = await Promise.all([
        db.series.findUnique({ where: { id }, include: ALIAS_SELECT }),
        db.content.findMany({
          where: withMaturity(memberWhere, scope),
          select: PROFILE_CONTENT_SELECT
        }),
        db.content.count({
          where: withMaturity(
            { ...memberWhere, ...buildProgressFilter(['completed'], requireUserId(req)) },
            scope
          )
        })
      ]);
      if (!series) {
        throw new HttpError(404, 'シリーズが見つかりません');
      }

      const usage = aggregateSeriesUsage(
        contents.map((c) => ({
          id: c.id,
          contentTypeId: c.contentTypeId,
          seriesId: id,
          volNumber: c.volNumber,
          thumbnailUrl: c.thumbnailPath ? `/api/media/${c.id}/thumbnail` : null
        }))
      );

      res.json({
        id: series.id,
        name: series.title,
        totalCount: contents.length,
        imageUrl: usage.get(id)?.representativeThumbnailUrl ?? null,
        finishedCount,
        credits: await loadSeriesCredits(db, contents),
        aliases: series.aliases.map((a) => a.name)
      });
    })
  );

  router.post(
    '/series',
    asyncHandler(async (req, res) => {
      const { title, aliases } = req.body;
      if (!title?.trim()) {
        throw new HttpError(400, 'title は必須です');
      }
      // 不正な別名で作成が中途半端に成立しないよう、作成前に検証する
      const aliasNames = aliases === undefined ? [] : parseAliasInput(aliases);
      const trimmedTitle = title.trim().normalize('NFC');
      // 「本名と別名に同じ文字列を置かない」（自分自身 / 他レコードとも。実装計画 D2）
      assertAliasesExcludeOwnName(trimmedTitle, aliasNames);
      await assertSeriesNameNotAliased(db, trimmedTitle);
      await assertSeriesAliasesAvailable(db, aliasNames);
      try {
        const s = await db.series.create({
          data: {
            title: trimmedTitle,
            // ネストで作ることでシリーズと別名が同一トランザクションに入る
            aliases:
              aliasNames.length > 0 ? { create: aliasNames.map((n) => ({ name: n })) } : undefined
          }
        });
        res.status(201).json({ ...s, aliases: [...aliasNames].sort() });
      } catch (e) {
        mapPrismaError(e, { duplicate: '同名のシリーズが既に存在します' });
      }
    })
  );

  router.put(
    '/series/:id',
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      // title / aliases の不変条件チェックに現在値が要るため、更新前に読む
      const existing = await db.series.findUnique({ where: { id }, include: ALIAS_SELECT });
      if (!existing) {
        throw new HttpError(404, 'シリーズが見つかりません');
      }

      const { title, aliases } = req.body;
      // aliases 未指定は「現状維持」。空配列（= クリア）と区別するため null を使う
      const nextAliases = aliases === undefined ? null : parseAliasInput(aliases);
      // ファイル名由来の NFD が混ざりうるため、書き込み時に NFC へ揃える（docs/lessons.md「Unicode 正規化」）。
      // title が未指定（undefined）の場合は元の挙動どおり Prisma がフィールドごと無視する
      const nextTitle = typeof title === 'string' ? title.normalize('NFC') : existing.title;
      const finalAliases = nextAliases ?? existing.aliases.map((a) => a.name);
      // 「本名と別名に同じ文字列を置かない」（実装計画 D2）。自分自身との比較は
      // 「置き換え後の別名リスト」で判定し、他レコードとの比較は selfId で自分を除いて
      // 判定する（改名しつつ旧名を別名へ落とす更新を1リクエストで通すため。D5）
      assertAliasesExcludeOwnName(nextTitle, finalAliases);
      if (nextTitle !== existing.title) {
        await assertSeriesNameNotAliased(db, nextTitle, id);
      }
      if (nextAliases !== null) {
        await assertSeriesAliasesAvailable(db, nextAliases, id);
      }

      try {
        // 本体更新と別名の置換は 1 tx に入れる（delete→create の間を読まれて
        // 別名だけ消えた状態を晒さないため）。aliases 未指定（現状維持）なら置換自体をしない
        const s = await db.$transaction(async (tx) => {
          const updated = await tx.series.update({
            where: { id },
            data: { title: typeof title === 'string' ? nextTitle : undefined }
          });
          if (nextAliases !== null) {
            await tx.seriesAlias.deleteMany({ where: { seriesId: id } });
            if (nextAliases.length > 0) {
              await tx.seriesAlias.createMany({
                data: nextAliases.map((n) => ({ seriesId: id, name: n }))
              });
            }
          }
          return updated;
        });
        res.json({ ...s, aliases: [...finalAliases].sort() });
      } catch (e) {
        mapPrismaError(e, { notFound: 'シリーズが見つかりません' });
      }
    })
  );

  router.delete(
    '/series/:id',
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      try {
        const s = await db.series.findUnique({
          where: { id },
          include: {
            _count: { select: { contents: true } }
          }
        });
        if (!s) {
          throw new HttpError(404, 'シリーズが見つかりません');
        }
        const usageCount = s._count.contents;
        if (usageCount > 0) {
          throw new HttpError(409, '使用中のため削除できません', { usageCount });
        }
        await db.series.delete({ where: { id } });
        res.json({ success: true });
      } catch (e) {
        mapPrismaError(e, { fkConflict: '使用中のため削除できません' });
      }
    })
  );

  return router;
}
