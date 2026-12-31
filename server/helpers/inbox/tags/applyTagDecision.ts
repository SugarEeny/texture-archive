import { lookupAutoSplitTagIds } from '../../autoSplitTags';
import { HttpError } from '../../HttpError';
import { Prisma, type PrismaClient } from '../../prismaClient';
import { attachAutoSplits } from './attachAutoSplits';
import { COLLECTED_TAGS, findWorkIdsByTagNames } from './loadTagInbox';
import type { TagDecisionResponse, TagRegisterOptions, TagSplitRequest } from './tagInboxDtoTypes';

/**
 * 未登録のタグを人が決めた結果を書く。登録・別名・分けるのどれも、決めたその場で
 * 「そのタグを採録に持つ登録済みの作品」へも付ける（今あるタグは消さない）。
 * 決めたことで `キャラA(制服)` が自動で分かれるようになれば、それを持つ作品にも付ける。
 */

/** SQLite の変数の上限に余裕を持たせた `IN` の区切り */
const IN_CHUNK = 500;

async function inChunks<K, T>(
  names: readonly K[],
  load: (part: K[]) => Promise<T[]>
): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < names.length; i += IN_CHUNK) {
    out.push(...(await load(names.slice(i, i + IN_CHUNK))));
  }
  return out;
}

/**
 * 不変条件: 同じ文字列をタグ名と別名の両方（や 2 つのタグ）に持たせない（`tags/crud.ts` と同じ）。
 * 一覧を見ている間に登録されていることがあるので、書く前に確かめる
 */
async function assertStillUnregistered(db: PrismaClient, names: readonly string[]): Promise<void> {
  const [tags, aliases] = await Promise.all([
    inChunks(names, (part) =>
      db.tag.findMany({ where: { title: { in: part } }, select: { title: true } })
    ),
    inChunks(names, (part) =>
      db.tagAlias.findMany({ where: { name: { in: part } }, select: { name: true } })
    )
  ]);
  const taken = tags[0]?.title ?? aliases[0]?.name;
  if (taken !== undefined) {
    throw new HttpError(409, `「${taken}」は、すでに登録されています`);
  }
}

/** 書いたばかりの名前から、付けるタグを引く先。どちらも名前の索引がある */
const REGISTERED = Prisma.sql`(SELECT title AS name, id AS tag_id FROM tags)`;
const ALIASED = Prisma.sql`(SELECT name, tag_id FROM tag_aliases)`;

/**
 * 決めたタグを、採録に持つ作品へまとめて付ける。better-sqlite3 は同期で、実行の間はサーバー全体が
 * 止まるので 1 文で書く。名前 → タグは本物の表の索引で引く（対応を JSON で渡して結ぶと索引が無く、
 * 「名前 × 全採録のタグ」の総当たりになる。架空の 3 万件で 300 個を決めると 16 秒かかった）
 */
async function attachToWorks(
  tx: Prisma.TransactionClient,
  names: readonly string[],
  source: Prisma.Sql
): Promise<void> {
  await tx.$executeRaw`
    INSERT OR IGNORE INTO content_tag_assignment (content_id, tag_id)
    SELECT DISTINCT c.id, target.tag_id
    FROM ${COLLECTED_TAGS}
    CROSS JOIN ${source} target ON target.name = j.value
    JOIN contents c
      ON c.platform_id = m.platform_id AND c.external_id = m.external_id AND c.deleted_at IS NULL
    WHERE j.value IN (SELECT value FROM json_each(${JSON.stringify(names)}))`;
}

async function finish(
  tx: Prisma.TransactionClient,
  names: readonly string[],
  source: Prisma.Sql
): Promise<TagDecisionResponse> {
  await attachToWorks(tx, names, source);
  return finishNames(tx, names.length, names);
}

/** 後始末: 自動で分かれるようになった表記も作品へ付け、「出さない」を解き、付けた作品を数える */
async function finishNames(
  tx: Prisma.TransactionClient,
  tagCount: number,
  names: readonly string[]
): Promise<TagDecisionResponse> {
  const splitNames = await attachAutoSplits(tx, names);
  await showTags(tx, names);
  const workIds = await findWorkIdsByTagNames(tx, [...names, ...splitNames]);
  return { tagCount, workCount: workIds.length };
}

async function assertParentsExist(db: PrismaClient, parentIds: number[]): Promise<void> {
  if (parentIds.length === 0) return;
  const found = await db.tag.count({ where: { id: { in: parentIds } } });
  if (found !== parentIds.length) throw new HttpError(404, '親タグが見つかりません');
}

async function assertCategoriesExist(db: PrismaClient, ids: (number | null)[]): Promise<void> {
  const wanted = [...new Set(ids)].filter((id) => id !== null);
  if (wanted.length === 0) return;
  const found = await db.tagCategory.count({ where: { id: { in: wanted } } });
  if (found !== wanted.length) throw new HttpError(404, 'タグの分類が見つかりません');
}

export async function registerTags(
  db: PrismaClient,
  names: readonly string[],
  { categoryId, adult, parentIds, primaryParentId }: TagRegisterOptions
): Promise<TagDecisionResponse> {
  await assertCategoriesExist(db, [categoryId]);
  await assertParentsExist(db, parentIds);
  await assertStillUnregistered(db, names);
  return db.$transaction(async (tx) => {
    await tx.tag.createMany({
      data: names.map((title) => ({ title, categoryId, adult, primaryParentId }))
    });
    if (parentIds.length > 0) {
      // 同じ名前のタグが無いことは確かめてあるので、名前で引けば作ったばかりのタグだけに当たる
      await tx.$executeRaw`
        INSERT INTO tag_relations (parent_id, child_id)
        SELECT parent.value, t.id
        FROM json_each(${JSON.stringify(parentIds)}) parent
        CROSS JOIN json_each(${JSON.stringify(names)}) n
        JOIN tags t ON t.title = n.value`;
    }
    return finish(tx, names, REGISTERED);
  });
}

export async function aliasTags(
  db: PrismaClient,
  names: readonly string[],
  tagId: number
): Promise<TagDecisionResponse> {
  const tag = await db.tag.findUnique({ where: { id: tagId }, select: { id: true } });
  if (!tag) throw new HttpError(404, 'まとめ先のタグが見つかりません');
  await assertStillUnregistered(db, names);
  return db.$transaction(async (tx) => {
    await tx.tagAlias.createMany({ data: names.map((name) => ({ name, tagId })) });
    return finish(tx, names, ALIASED);
  });
}

/**
 * 分けた結果が、次に届いたときに自動で分かれる形（`autoSplitTags.ts`）と同じかを確かめる。
 * 別名を作らないので、違うものを通すと、分けたのに一覧に残り、次に届いても付かない
 */
async function assertSplitsRepeat(
  tx: Prisma.TransactionClient,
  splits: readonly { name: string; tagIds: number[] }[]
): Promise<void> {
  const repeated = await lookupAutoSplitTagIds(
    splits.map(({ name }) => name),
    tx
  );
  for (const { name, tagIds } of splits) {
    const auto = new Set(repeated.get(name));
    if (auto.size !== tagIds.length || !tagIds.every((id) => auto.has(id))) {
      throw new HttpError(400, `「${name}」は、この分け方では次から自動で分かれません`);
    }
  }
}

/**
 * 未登録の `キャラA(制服)` を `キャラA` と `制服` に分ける。無いタグは作る。
 *
 * **分けた先に別名は付けない**（衣装のタグに、関係の無いキャラの名前が増えていくため）。次に届いた
 * ときも同じように付くのは `autoSplitTags.ts` の規則によるので、規則で分かれるものだけを受け付ける
 */
export async function splitTags(
  db: PrismaClient,
  { splits, newTags }: TagSplitRequest
): Promise<TagDecisionResponse> {
  const names = splits.map((split) => split.name);
  const newNames = newTags.map((tag) => tag.name);
  const tagIds = [...new Set(splits.flatMap((split) => split.tagIds))];
  const found = await inChunks(tagIds, (part) =>
    db.tag.findMany({ where: { id: { in: part } }, select: { id: true } })
  );
  if (found.length !== tagIds.length) throw new HttpError(404, '分ける先のタグが見つかりません');
  await assertCategoriesExist(
    db,
    newTags.map((tag) => tag.categoryId)
  );
  await assertStillUnregistered(db, [...names, ...newNames]);
  return db.$transaction(async (tx) => {
    await tx.tag.createMany({
      data: newTags.map(({ name, categoryId, adult }) => ({ title: name, categoryId, adult }))
    });
    const created = await inChunks(newNames, (part) =>
      tx.tag.findMany({ where: { title: { in: part } }, select: { id: true, title: true } })
    );
    const idByName = new Map(created.map(({ id, title }) => [title, id]));
    await assertSplitsRepeat(
      tx,
      splits.map((split) => ({
        name: split.name,
        tagIds: [...split.tagIds, ...split.newNames.map((name) => idByName.get(name)!)]
      }))
    );
    // 作ったタグの名前そのものも採録に届いていることがある。登録したときと同じく作品へ付ける
    await attachToWorks(tx, newNames, REGISTERED);
    return finishNames(tx, names.length, [...names, ...newNames]);
  });
}

async function showTags(db: Prisma.TransactionClient, names: readonly string[]): Promise<void> {
  for (let i = 0; i < names.length; i += IN_CHUNK) {
    await db.collectedHiddenTag.deleteMany({
      where: { name: { in: names.slice(i, i + IN_CHUNK) } }
    });
  }
}

/** 一覧に出さない / また出す。何度呼んでも同じ結果になる */
export async function setTagsHidden(
  db: PrismaClient,
  names: readonly string[],
  hidden: boolean
): Promise<void> {
  await db.$transaction(async (tx) => {
    await showTags(tx, names);
    if (hidden) await tx.collectedHiddenTag.createMany({ data: names.map((name) => ({ name })) });
  });
}
