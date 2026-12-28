import { Router } from 'express';
import { Prisma, type PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { mapPrismaError } from '../../helpers/prismaErrorHandler';
import { removeTagIcons } from '../../helpers/tags/removeTagIcons';
import { normalizeAliasList } from '../../helpers/entityAliases';
import { requireScope } from '../../middleware/accessScope';
import { isTagVisible, tagVisibleWhere } from '../../helpers/tagScope';
import { invalidateStatsCache } from '../../helpers/stats/statsCache';

/** body の adult を読む。未指定は undefined、boolean 以外は 400 */
function parseAdult(raw: unknown): boolean | undefined {
  if (raw === undefined) return undefined;
  if (typeof raw !== 'boolean')
    throw new HttpError(400, 'adult は true / false で指定してください');
  return raw;
}

/**
 * 不変条件の片側: これから名乗る title が、どこかのタグの別名として押さえられていないか。
 * NFC 保存された別名と突き合わせるため、比較する側も NFC に寄せてから引く。
 * @throws HttpError(409) 同じ文字列の別名が既にある場合
 */
async function assertTitleNotAliased(db: PrismaClient, title: string): Promise<void> {
  const alias = await db.tagAlias.findFirst({
    where: { name: title.normalize('NFC') },
    select: { name: true }
  });
  if (alias) {
    throw new HttpError(409, 'その名前は別名として登録されています');
  }
}

/**
 * 不変条件のもう片側: 別名にしようとしている name が、既にタグ名として使われていないか。
 *
 * Tag は `@@unique([title, primaryParentId])` なので **title 単体は一意ではない**
 * （別の親の下に同名タグが並び得る）。ここで知りたいのは「その名前のタグが1つでもあるか」
 * だけなので findFirst で足りる（findUnique は title だけでは引けない）。
 *
 * 自分自身（selfId）は除く。「改名しつつ旧名を別名に落とす」更新を1リクエストで通すため
 * （更新前の DB にはまだ旧 title を名乗る自分がいる）。
 * @throws HttpError(409) 同じ名前のタグが他に存在する場合
 */
async function assertAliasesNotTagTitles(
  db: PrismaClient,
  names: string[],
  // 更新のときは自分を除く（改名しつつ旧名を別名に落とす1リクエスト更新を通すため）。
  // 作成のときは自分がまだ居ないので省略する
  selfId?: number
): Promise<void> {
  if (names.length === 0) return;
  const conflict = await db.tag.findFirst({
    where: { title: { in: names }, ...(selfId !== undefined && { id: { not: selfId } }) },
    select: { title: true }
  });
  if (conflict) {
    throw new HttpError(409, `その名前のタグが既に存在します: ${conflict.title}`);
  }
}

/** 別名を全置換する。delete → create の順序に意味があるので直列に実行する */
async function replaceTagAliases(db: PrismaClient, tagId: number, names: string[]): Promise<void> {
  await db.tagAlias.deleteMany({ where: { tagId } });
  if (names.length === 0) return;
  await db.tagAlias.createMany({ data: names.map((name) => ({ tagId, name })) });
}

/** 作品の条件で絞った付与をタグごとに数える（1 クエリ）。付与の無いタグは Map に入らない */
async function countAssignmentsByTag(
  db: PrismaClient,
  content: Prisma.ContentWhereInput
): Promise<Map<number, number>> {
  const rows = await db.contentTagAssignment.groupBy({
    by: ['tagId'],
    where: { content },
    _count: { _all: true }
  });
  return new Map(rows.map((r) => [r.tagId, r._count._all]));
}

export function createTagsCrudRouter(db: PrismaClient, dataDir: string) {
  const router = Router();

  router.get(
    '/tags',
    asyncHandler(async (req, res) => {
      const scope = requireScope(req);
      // usageCount（全付与 = 削除・統合の影響）に加えて、一覧基準の件数（/tags の作品数と同じ定義）と
      // ゴミ箱の内数を返す。Prisma の _count は同じリレーションを条件違いで 2 回数えられないので groupBy で取る
      const [tags, activeCounts, trashedCounts] = await Promise.all([
        db.tag.findMany({
          where: tagVisibleWhere(scope),
          select: {
            id: true,
            title: true,
            categoryId: true,
            iconPath: true,
            adult: true,
            primaryParentId: true,
            primaryParent: { select: { title: true, adult: true } },
            // 見えない親は後処理で落とす（親の adult を同じ select で読む）
            parents: { select: { parentId: true, parent: { select: { adult: true } } } },
            // 1000タグ規模を全件返すので、別名はタグごとの追加クエリ（N+1）ではなく
            // この select に相乗りさせて一括で取る
            aliases: { select: { name: true }, orderBy: { name: 'asc' } },
            _count: { select: { contentTagAssignments: true } }
          },
          orderBy: { title: 'asc' }
        }),
        countAssignmentsByTag(db, { deletedAt: null, parentContentId: null }),
        countAssignmentsByTag(db, { deletedAt: { not: null } })
      ]);
      res.json(
        tags.map((t) => {
          // 主たる親が見えないときは、親が居ないタグとして返す（id も title も出さない）
          const primaryVisible = !t.primaryParent || isTagVisible(scope, t.primaryParent.adult);
          return {
            id: t.id,
            name: t.title,
            categoryId: t.categoryId,
            iconPath: t.iconPath,
            adult: t.adult,
            primaryParentId: primaryVisible ? (t.primaryParentId ?? null) : null,
            primaryParentTitle: primaryVisible ? (t.primaryParent?.title ?? null) : null,
            parentIds: t.parents
              .filter((r) => isTagVisible(scope, r.parent.adult))
              .map((r) => r.parentId),
            aliases: t.aliases.map((a) => a.name),
            usageCount: t._count.contentTagAssignments,
            contentCount: activeCounts.get(t.id) ?? 0,
            trashedCount: trashedCounts.get(t.id) ?? 0
          };
        })
      );
    })
  );

  router.post(
    '/tags',
    asyncHandler(async (req, res) => {
      const { name, categoryId, parentIds, primaryParentId, aliases } = req.body;
      if (!name?.trim()) {
        throw new HttpError(400, 'タグ名は必須です');
      }
      const adult = parseAdult(req.body.adult) ?? false;

      const nextAliases = aliases === undefined ? [] : normalizeAliasList(aliases);
      const resolvedPrimaryParentId = primaryParentId ?? null;
      // タイトルも別名側（normalizeAliasList / assertTitleNotAliased）と同じ NFC に揃える。
      // 引く側の tagResolver / entityResolver.findOrCreateByName が NFC でしか照合しないため、
      // NFD のまま保存された title は二度と引き当てられず同名タグが増える。
      // ただし**大小は畳まない** — Tag.title の @@unique と揃え、`ABC` と `abc` は別タグにする
      const title = name.trim().normalize('NFC');

      // SQLiteはNULL同士をUNIQUE制約で区別しないため、トップレベルの重複はアプリ側で防ぐ
      if (resolvedPrimaryParentId === null) {
        const exists = await db.tag.findFirst({
          where: { title, primaryParentId: null }
        });
        if (exists) {
          throw new HttpError(409, '同じ名前のタグが既に存在します');
        }
      }

      await assertTitleNotAliased(db, title);
      // 自分の名前を自分の別名にはできない（同じ文字列が title と別名の両方に立つ）。
      // assertAliasesNotTagTitles は既存タグしか見ないので、作成時はここで別に弾く
      if (nextAliases.includes(title)) {
        throw new HttpError(409, 'タグ名と同じ別名は登録できません');
      }
      await assertAliasesNotTagTitles(db, nextAliases);

      try {
        const tag = await db.tag.create({
          data: {
            title,
            primaryParentId: resolvedPrimaryParentId,
            categoryId: categoryId || null,
            adult,
            parents:
              Array.isArray(parentIds) && parentIds.length > 0
                ? { create: parentIds.map((parentId: number) => ({ parentId })) }
                : undefined,
            // ネストで作ることでタグと別名が同一トランザクションに入る
            // （別々に書くと 409 の途中で「別名の無いタグ」が残りうる）
            aliases:
              nextAliases.length > 0 ? { create: nextAliases.map((n) => ({ name: n })) } : undefined
          }
        });
        res.json({
          id: tag.id,
          name: tag.title,
          categoryId: tag.categoryId,
          primaryParentId: tag.primaryParentId,
          adult: tag.adult,
          aliases: [...nextAliases].sort()
        });
      } catch (e) {
        mapPrismaError(e, { duplicate: '同じ名前のタグが既に存在します' });
      }
    })
  );

  router.put(
    '/tags/:id',
    asyncHandler(async (req, res) => {
      const id = parseInt(req.params.id as string);
      const existing = await db.tag.findUnique({ where: { id } });
      if (!existing) {
        throw new HttpError(404, 'Tag not found');
      }

      const { title, categoryId, primaryParentId, parentIds, aliases } = req.body;
      const nextAdult = parseAdult(req.body.adult);

      // aliases 未指定は「現状維持」。空配列（= クリア）と区別するため null を使う
      const nextAliases = aliases === undefined ? null : normalizeAliasList(aliases);
      // null は「現状維持」として無視する（そのまま流すとタイトルが "null" になる）。
      // 作成側と同じく NFC へ揃える（大小は畳まない）。改名で NFD が混ざると
      // tagResolver から引けないタグができるため、更新経路にも同じ正規化が要る
      const nextTitle = typeof title === 'string' ? title.trim().normalize('NFC') : null;

      // 不変条件は書き込みの前に確認する（途中まで書いてから弾くと中途半端な状態が残る）。
      // title が変わらないなら新たな違反は生まれないので問い合わせない
      if (nextTitle !== null && nextTitle !== existing.title) {
        await assertTitleNotAliased(db, nextTitle);
      }
      if (nextAliases !== null) {
        await assertAliasesNotTagTitles(db, nextAliases, id);
      }

      // parentIds が指定された場合は TagRelation を再作成
      if (Array.isArray(parentIds)) {
        await db.tagRelation.deleteMany({ where: { childId: id } });
        if (parentIds.length > 0) {
          await db.tagRelation.createMany({
            data: parentIds.map((parentId: number) => ({ parentId, childId: id }))
          });
        }
      }

      const updated = await db.tag.update({
        where: { id },
        data: {
          ...(nextTitle !== null && { title: nextTitle }),
          ...(categoryId !== undefined && { categoryId: categoryId ?? null }),
          ...(primaryParentId !== undefined && { primaryParentId: primaryParentId ?? null }),
          ...(nextAdult !== undefined && { adult: nextAdult })
        },
        select: {
          id: true,
          title: true,
          categoryId: true,
          primaryParentId: true,
          adult: true,
          aliases: { select: { name: true }, orderBy: { name: 'asc' } }
        }
      });
      // 隠す対象が変わるので、タグ経由の集計（統計）を捨てる
      if (nextAdult !== undefined && nextAdult !== existing.adult) invalidateStatsCache('library');

      let aliasNames = updated.aliases.map((a) => a.name);
      if (nextAliases !== null) {
        await replaceTagAliases(db, id, nextAliases);
        aliasNames = [...nextAliases].sort();
      }

      res.json({
        id: updated.id,
        name: updated.title,
        categoryId: updated.categoryId,
        primaryParentId: updated.primaryParentId,
        adult: updated.adult,
        aliases: aliasNames
      });
    })
  );

  router.delete(
    '/tags/:id',
    asyncHandler(async (req, res) => {
      const id = parseInt(req.params.id as string);
      const existing = await db.tag.findUnique({ where: { id } });
      if (!existing) {
        throw new HttpError(404, 'Tag not found');
      }
      await db.tag.delete({ where: { id } });
      await removeTagIcons(dataDir, [id]);
      res.json({ success: true });
    })
  );

  return router;
}
