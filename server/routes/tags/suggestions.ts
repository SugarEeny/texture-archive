import { Router } from 'express';
import { Prisma, type PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { withMaturity } from '../../helpers/contentScope';
import { toMatchKey } from '../../helpers/matchKey';
import { tagVisibleWhere } from '../../helpers/tagScope';
import { requireScope } from '../../middleware/accessScope';

const SUGGESTION_LIMIT = 30;

/** タグ本体・別名経由のどちらのヒットでも同じ形で候補を組み立てる */
const tagSuggestionSelect = {
  id: true,
  title: true,
  categoryId: true,
  _count: { select: { contentTagAssignments: true } }
} satisfies Prisma.TagSelect;

type TagSuggestionRow = {
  id: number;
  title: string;
  categoryId: number | null;
  _count: { contentTagAssignments: number };
};

function toTagSuggestion(tag: TagSuggestionRow, matchedAlias?: string) {
  return {
    id: tag.id,
    name: tag.title,
    categoryId: tag.categoryId,
    usageCount: tag._count.contentTagAssignments,
    // 別名経由のヒットだけ由来を返す（UI が「（旧: 太郎）」と補足を出せるように）
    ...(matchedAlias === undefined ? {} : { matchedAlias })
  };
}

/** ヘッダー検索の人物・出版社・シリーズ: 本名または別名の照合キー（かな畳み込み済み）への部分一致 */
function nameOrAliasContains(field: 'name' | 'title', key: string) {
  const keyField = field === 'name' ? 'nameKey' : 'titleKey';
  return {
    OR: [{ [keyField]: { contains: key } }, { aliases: { some: { nameKey: { contains: key } } } }]
  };
}

const ALIAS_NAMES = { aliases: { select: { name: true } } } as const;

/**
 * 本名で当たっていなければ、当たった別名を `matchedAlias` として付ける（UI が「（旧: ○○）」と補足する）。
 * 照合は DB と同じ toMatchKey 同士で比べる（かな・大小の揺れを畳む）。別名の配列そのものは返さない。
 */
function withMatchedAlias<T extends { aliases: { name: string }[] }>(
  row: T,
  name: string,
  key: string
): Omit<T, 'aliases'> & { matchedAlias?: string } {
  const { aliases, ...rest } = row;
  if (toMatchKey(name).includes(key)) return rest;
  const hit = aliases.find((a) => toMatchKey(a.name).includes(key));
  return hit ? { ...rest, matchedAlias: hit.name } : rest;
}

export function createTagsSuggestionsRouter(db: PrismaClient) {
  const router = Router();

  router.get(
    '/search-suggestions',
    asyncHandler(async (req, res) => {
      // toMatchKey が NFC 正規化も含むので、NFD 入力（濁点が結合文字）でもマッチする
      const q = ((req.query.q as string) || '').trim();
      if (!q) {
        res.json({ contents: [], publishers: [], creators: [], series: [] });
        return;
      }

      const key = toMatchKey(q);
      const [contents, publishers, creators, series] = await Promise.all([
        db.content.findMany({
          // サジェストも「作品を返す GET 経路」。視聴制限を効かせないとタイトルと id が漏れる
          where: withMaturity(
            { parentContentId: null, deletedAt: null, titleKey: { contains: key } },
            requireScope(req)
          ),
          select: { id: true, title: true, thumbnailPath: true, contentTypeId: true },
          take: 5
        }),
        db.publisher.findMany({
          // 読み（nameReading）の照合キーでも当てる
          where: {
            OR: [nameOrAliasContains('name', key), { nameReadingKey: { contains: key } }]
          },
          select: { id: true, name: true, nameReading: true, iconPath: true, ...ALIAS_NAMES },
          take: 5
        }),
        db.creator.findMany({
          where: nameOrAliasContains('name', key),
          select: { id: true, name: true, iconPath: true, ...ALIAS_NAMES },
          take: 5
        }),
        db.series.findMany({
          where: nameOrAliasContains('title', key),
          select: { id: true, title: true, ...ALIAS_NAMES },
          take: 5
        })
      ]);

      res.json({
        // 生のファイルパスは公開せず、配信 API の URL に変換して返す
        contents: contents.map((c) => ({
          id: c.id,
          title: c.title,
          thumbnailUrl: c.thumbnailPath ? `/api/media/${c.id}/thumbnail` : null,
          contentTypeId: c.contentTypeId
        })),
        publishers: publishers.map(({ nameReading, ...p }) => {
          // 読みで当たった行は「旧名」ではないので、別名が重ねて当たっていても matchedAlias を付けない
          const byReading = nameReading !== null && toMatchKey(nameReading).includes(key);
          return withMatchedAlias(p, byReading ? nameReading : p.name, key);
        }),
        creators: creators.map((c) => withMatchedAlias(c, c.name, key)),
        // 一覧・個別ページの共通部品が name を期待するため title を name に読み替える
        series: series.map(({ title, ...s }) => ({
          ...withMatchedAlias(s, title, key),
          name: title
        }))
      });
    })
  );

  router.get(
    '/tag-suggestions',
    asyncHandler(async (req, res) => {
      const currentTags = ((req.query.tags as string) || '').split(',').filter((t) => t);
      // 照合は toMatchKey（NFC・小文字・かな畳み込み）で行う
      const q = (req.query.q as string) || '';
      const categoryIdParam = req.query.categoryId as string | undefined;

      // 別名経由の候補にも同じ除外・絞り込みを効かせるため、タグ側の条件を先に組む
      const tagScope: Prisma.TagWhereInput = { ...tagVisibleWhere(requireScope(req)) };
      if (currentTags.length > 0) tagScope.title = { notIn: currentTags };
      if (categoryIdParam !== undefined) {
        tagScope.categoryId = categoryIdParam === '0' ? null : parseInt(categoryIdParam);
      }

      // 空クエリ（＝利用数順の一覧）は別名を混ぜず、DB で利用数順に上限件数だけ取る
      if (!q) {
        const tags = await db.tag.findMany({
          where: tagScope,
          select: tagSuggestionSelect,
          orderBy: { contentTagAssignments: { _count: 'desc' } },
          take: SUGGESTION_LIMIT
        });
        res.json(tags.map((t) => toTagSuggestion(t)));
        return;
      }

      // かなの揺れは LIKE で畳めないため、スコープ内の全タグ（と別名）を読んで JS 側で照合する
      const tags = await db.tag.findMany({
        where: tagScope,
        select: { ...tagSuggestionSelect, aliases: { select: { name: true } } }
      });
      const key = toMatchKey(q);
      const byUsageDesc = (a: TagSuggestionRow, b: TagSuggestionRow) =>
        b._count.contentTagAssignments - a._count.contentTagAssignments;

      // タイトル直接一致を先に、別名だけの一致を後ろへ（どちらも利用数の多い順）
      const direct = tags.filter((t) => toMatchKey(t.title).includes(key)).sort(byUsageDesc);
      const aliasHits = tags
        .filter((t) => !toMatchKey(t.title).includes(key))
        .flatMap((t) => {
          const alias = t.aliases.find((a) => toMatchKey(a.name).includes(key));
          return alias ? [{ tag: t, alias: alias.name }] : [];
        })
        .sort((a, b) => byUsageDesc(a.tag, b.tag));

      res.json(
        [
          ...direct.map((t) => toTagSuggestion(t)),
          ...aliasHits.map((h) => toTagSuggestion(h.tag, h.alias))
        ].slice(0, SUGGESTION_LIMIT)
      );
    })
  );

  return router;
}
