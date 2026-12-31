// @vitest-environment node
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import express from 'express';
import request from 'supertest';
import { createTestDb } from '../../test/createTestApp';
import { stubAuth } from '../../test/stubAuth';
import { errorHandler } from '../../middleware/errorHandler';
import { createInboxRouter } from '.';

// 採録・作品・タグを無条件 deleteMany するため専用 numbered DB
const db = createTestDb('test295.db');
let siteId: number;

function buildApp(role = 'admin') {
  const app = express();
  app.use(express.json());
  app.use(stubAuth({ role }));
  app.use('/api', createInboxRouter(db, '/nonexistent'));
  app.use(errorHandler);
  return app;
}
const app = buildApp();

beforeEach(async () => {
  await db.collectedMetadata.deleteMany();
  await db.collectedHiddenTag.deleteMany();
  await db.content.deleteMany();
  await db.tag.deleteMany();
  await db.tagCategory.deleteMany();
  await db.platform.deleteMany();
  await db.contentType.upsert({
    where: { id: 'image' },
    create: { id: 'image', name: '画像' },
    update: {}
  });
  siteId = (await db.platform.create({ data: { name: 'サイト', type: 'purchase' } })).id;
});
afterAll(async () => {
  await db.$disconnect();
});

/** 採録と、それに一致する登録済みの作品を作る */
async function workWithTags(externalId: string, tagNames: string[], over: object = {}) {
  await db.collectedMetadata.create({
    data: {
      platformId: siteId,
      externalId,
      title: externalId,
      url: `https://example.com/${externalId}`,
      payload: JSON.stringify({ title: externalId, tagNames }),
      moduleVersion: 1,
      collectedAt: new Date()
    }
  });
  const data = { title: externalId, contentTypeId: 'image', platformId: siteId, externalId };
  return db.content.create({ data: { ...data, ...over } });
}
async function tagsOf(contentId: number) {
  const rows = await db.contentTagAssignment.findMany({
    where: { contentId },
    select: { tag: { select: { title: true } } }
  });
  return rows.map((r) => r.tag.title).sort();
}
const post = (path: string, body: object) =>
  request(app).post(`/api/inbox/tags/${path}`).send(body);
const listed = async () => {
  const { body } = await request(app).get('/api/inbox/tags').expect(200);
  return (body.items as { name: string; hidden: boolean }[]).map(({ name, hidden }) => ({
    name,
    hidden
  }));
};

describe('未登録のタグ', () => {
  it('管理者だけが見られる', async () => {
    await request(buildApp('user')).get('/api/inbox/tags').expect(403);
  });

  it('選んだタグの、付ける作品の数と採録の例を返す', async () => {
    await workWithTags('1', ['制服']);
    const { body } = await post('usage', { names: ['制服'] }).expect(200);
    expect(body).toMatchObject({ workCount: 1, samples: [{ title: '1', thumbnailUrl: null }] });
  });

  it('新しく登録し、採録に持つ作品へ付ける。今あるタグは消さず、ゴミ箱の作品には付けない', async () => {
    const category = await db.tagCategory.create({ data: { name: '衣装' } });
    const first = await workWithTags('1', ['制服', '学園']);
    const trashed = await workWithTags('2', ['制服'], { deletedAt: new Date() });
    await db.tag.create({
      data: { title: '自分のタグ', contentTagAssignments: { create: { contentId: first.id } } }
    });
    const { body } = await post('register', {
      names: ['制服', '学園'],
      categoryId: category.id,
      adult: true
    }).expect(200);
    expect(body).toEqual({ tagCount: 2, workCount: 1 });
    expect(await db.tag.findFirstOrThrow({ where: { title: '制服' } })).toMatchObject({
      categoryId: category.id,
      adult: true
    });
    expect(await tagsOf(first.id)).toEqual(['制服', '学園', '自分のタグ'].sort());
    expect(await tagsOf(trashed.id)).toEqual([]);
    expect(await listed()).toEqual([]);
  });

  it('まとめて登録したタグの全部に、同じ親タグと主の親を付ける', async () => {
    const [school, clothes] = await Promise.all(
      ['学校', '衣装'].map((title) => db.tag.create({ data: { title } }))
    );
    const work = await workWithTags('1', ['制服', '体操着']);
    await post('register', {
      names: ['制服', '体操着'],
      // 同じ親が重なっていても 1 回だけ付ける
      parentIds: [school.id, clothes.id, clothes.id],
      primaryParentId: clothes.id
    }).expect(200);
    for (const title of ['制服', '体操着']) {
      const tag = await db.tag.findFirstOrThrow({ where: { title }, include: { parents: true } });
      expect(tag.primaryParentId).toBe(clothes.id);
      expect(tag.parents.map((p) => p.parentId).sort()).toEqual([school.id, clothes.id].sort());
    }
    // 作品に付くのは採録にあるタグだけ
    expect(await tagsOf(work.id)).toEqual(['体操着', '制服'].sort());
  });

  it('親タグが無い・主の親が親に入っていないなら、何も書かずに断る', async () => {
    const parent = await db.tag.create({ data: { title: '衣装' } });
    await post('register', { names: ['制服'], parentIds: [parent.id, 999999] }).expect(404);
    await post('register', { names: ['制服'], primaryParentId: parent.id }).expect(400);
    expect(await db.tag.count()).toBe(1);
  });

  it('まとめて 1 つのタグの別名にし、どちらも持つ作品には 1 回だけ付ける', async () => {
    const tag = await db.tag.create({ data: { title: '猫耳' } });
    const both = await workWithTags('1', ['ねこみみ', 'ネコミミ']);
    const already = await workWithTags('2', ['ネコミミ']);
    await db.contentTagAssignment.create({ data: { contentId: already.id, tagId: tag.id } });
    const { body } = await post('alias', {
      names: ['ねこみみ', 'ネコミミ'],
      tagId: tag.id
    }).expect(200);
    expect(body).toEqual({ tagCount: 2, workCount: 2 });
    expect(await tagsOf(both.id)).toEqual(['猫耳']);
    expect(await tagsOf(already.id)).toEqual(['猫耳']);
    const aliases = await db.tagAlias.findMany({ orderBy: { name: 'asc' } });
    expect(aliases.map((a) => a.name)).toEqual(['ねこみみ', 'ネコミミ']);
    expect(await listed()).toEqual([]);
  });

  it.each([
    ['register', () => ({})],
    ['alias', (tagId: number) => ({ tagId })]
  ])('見ている間に 1 つでも登録されていたら、何も書かずに断る（%s）', async (path, extra) => {
    const tag = await db.tag.create({
      data: { title: '猫耳', aliases: { create: { name: 'ねこみみ' } } }
    });
    const work = await workWithTags('1', ['制服', 'ねこみみ']);
    const res = await post(path, { names: ['制服', 'ねこみみ'], ...extra(tag.id) }).expect(409);
    expect(res.body.error).toContain('ねこみみ');
    expect(await db.tag.count()).toBe(1);
    expect(await db.tagAlias.count()).toBe(1);
    expect(await tagsOf(work.id)).toEqual([]);
  });

  it('まとめ先のタグや分類が無ければ断る', async () => {
    await post('alias', { names: ['制服'], tagId: 999999 }).expect(404);
    await post('register', { names: ['制服'], categoryId: 999999 }).expect(404);
    await post('register', { names: [] }).expect(400);
    expect(await db.tag.count()).toBe(0);
  });

  it('「出さない」にして、後で戻せる。採録も作品も変えない', async () => {
    const work = await workWithTags('1', ['新着', '制服']);
    await post('hide', { names: ['新着'], hidden: true }).expect(200);
    // 2 回目も失敗しない
    await post('hide', { names: ['新着', '制服'], hidden: true }).expect(200);
    await post('hide', { names: ['制服'], hidden: false }).expect(200);
    expect(await listed()).toEqual([
      { name: '制服', hidden: false },
      { name: '新着', hidden: true }
    ]);
    expect(await tagsOf(work.id)).toEqual([]);
  });

  describe('決めたことで「キャラ(衣装)」が分かれるようになったとき', () => {
    const costume = () => db.tagCategory.create({ data: { name: '衣装', autoSplit: true } });

    it('衣装を登録すると、その衣装のキャラを持つ作品にも両方を付ける', async () => {
      const { id: categoryId } = await costume();
      await db.tag.create({ data: { title: 'キャラA' } });
      const plain = await workWithTags('1', ['制服']);
      const dressed = await workWithTags('2', ['キャラA(制服)', 'キャラB(制服)']);
      const other = await workWithTags('3', ['キャラA(水着)']);
      const trashed = await workWithTags('4', ['キャラA(制服)'], { deletedAt: new Date() });
      const { body } = await post('register', { names: ['制服'], categoryId }).expect(200);
      expect(body).toEqual({ tagCount: 1, workCount: 2 });
      expect(await tagsOf(plain.id)).toEqual(['制服']);
      expect(await tagsOf(dressed.id)).toEqual(['キャラA', '制服'].sort());
      expect(await tagsOf(other.id)).toEqual([]);
      expect(await tagsOf(trashed.id)).toEqual([]);
      expect(await db.tagAlias.count()).toBe(0);
      expect((await listed()).map((t) => t.name).sort()).toEqual(
        ['キャラA(水着)', 'キャラB(制服)'].sort()
      );
    });

    it('印の無いカテゴリーで登録したら付けない', async () => {
      await costume();
      const { id: categoryId } = await db.tagCategory.create({ data: { name: '属性' } });
      await db.tag.create({ data: { title: 'キャラA' } });
      const work = await workWithTags('1', ['制服', 'キャラA(制服)']);
      await post('register', { names: ['制服'], categoryId }).expect(200);
      expect(await tagsOf(work.id)).toEqual(['制服']);
    });

    it('キャラを登録しても、キャラの別名にしても付ける', async () => {
      const { id: categoryId } = await costume();
      await db.tag.create({ data: { title: '制服', categoryId } });
      const byName = await workWithTags('1', ['キャラA', 'キャラA(制服)']);
      const byAlias = await workWithTags('2', ['エー', 'エー(制服)']);
      await post('register', { names: ['キャラA'] }).expect(200);
      expect(await tagsOf(byName.id)).toEqual(['キャラA', '制服'].sort());
      const { id: tagId } = await db.tag.findFirstOrThrow({ where: { title: 'キャラA' } });
      await post('alias', { names: ['エー'], tagId }).expect(200);
      expect(await tagsOf(byAlias.id)).toEqual(['キャラA', '制服'].sort());
    });

    it('分けて新しい衣装を作ると、同じ衣装のほかのキャラを持つ作品にも付ける', async () => {
      const { id: categoryId } = await costume();
      const a = await db.tag.create({ data: { title: 'キャラA' } });
      await db.tag.create({ data: { title: 'キャラB' } });
      await workWithTags('1', ['キャラA(制服)']);
      const second = await workWithTags('2', ['キャラB(制服)']);
      const { body } = await post('split', {
        splits: [{ name: 'キャラA(制服)', tagIds: [a.id], newNames: ['制服'] }],
        newTags: [{ name: '制服', categoryId, adult: false }]
      }).expect(200);
      expect(body.workCount).toBe(2);
      expect(await tagsOf(second.id)).toEqual(['キャラB', '制服'].sort());
    });
  });

  describe('分ける', () => {
    let costumeId: number;
    beforeEach(async () => {
      costumeId = (await db.tagCategory.create({ data: { name: '衣装', autoSplit: true } })).id;
    });
    const target = (name: string, categoryId: number | null = null, adult = false) => ({
      name,
      categoryId,
      adult
    });

    it('登録済みのタグと新しいタグに分けて作品へ付け、別名は作らない', async () => {
      const hero = await db.tag.create({ data: { title: 'キャラA' } });
      const work = await workWithTags('1', ['キャラA(制服)']);
      const trashed = await workWithTags('2', ['キャラA(制服)'], { deletedAt: new Date() });

      const { body } = await post('split', {
        splits: [{ name: 'キャラA(制服)', tagIds: [hero.id], newNames: ['制服'] }],
        newTags: [target('制服', costumeId, true)]
      }).expect(200);

      expect(body).toEqual({ tagCount: 1, workCount: 1 });
      expect(await tagsOf(work.id)).toEqual(['キャラA', '制服'].sort());
      expect(await tagsOf(trashed.id)).toEqual([]);
      expect(await db.tag.findFirstOrThrow({ where: { title: '制服' } })).toMatchObject({
        categoryId: costumeId,
        adult: true
      });
      expect(await db.tagAlias.count()).toBe(0);
      expect(await listed()).toEqual([]);
    });

    it('同じ新しいタグに分けるものが複数あっても、タグは 1 つだけ作る', async () => {
      const first = await workWithTags('1', ['キャラA(制服)', 'キャラB(制服)']);
      await post('split', {
        splits: [
          { name: 'キャラA(制服)', tagIds: [], newNames: ['キャラA', '制服'] },
          { name: 'キャラB(制服)', tagIds: [], newNames: ['キャラB', '制服'] }
        ],
        newTags: [target('キャラA'), target('キャラB'), target('制服', costumeId)]
      }).expect(200);
      expect(await db.tag.count()).toBe(3);
      expect(await tagsOf(first.id)).toEqual(['キャラA', 'キャラB', '制服'].sort());
    });

    it('新しく作るタグの名前そのものを採録に持つ作品にも付け、「出さない」も解く', async () => {
      await workWithTags('1', ['キャラA(制服)']);
      const plain = await workWithTags('2', ['制服']);
      await post('hide', { names: ['制服'], hidden: true }).expect(200);
      const { body } = await post('split', {
        splits: [{ name: 'キャラA(制服)', tagIds: [], newNames: ['キャラA', '制服'] }],
        newTags: [target('キャラA'), target('制服', costumeId)]
      }).expect(200);
      expect(body.workCount).toBe(2);
      expect(await tagsOf(plain.id)).toEqual(['制服']);
      expect(await db.collectedHiddenTag.count()).toBe(0);
    });

    it('見ている間に分け先が全部登録されていても、作品へ付ける', async () => {
      const hero = await db.tag.create({ data: { title: 'キャラA' } });
      const uniform = await db.tag.create({ data: { title: '制服', categoryId: costumeId } });
      const work = await workWithTags('1', ['キャラA(制服)']);
      await post('split', {
        splits: [{ name: 'キャラA(制服)', tagIds: [hero.id, uniform.id], newNames: [] }],
        newTags: []
      }).expect(200);
      expect(await tagsOf(work.id)).toEqual(['キャラA', '制服'].sort());
    });

    it('次から自動で分かれない分け方は、何も書かずに断る', async () => {
      const hero = await db.tag.create({ data: { title: 'キャラA' } });
      const work = await workWithTags('1', ['キャラA(制服)', '制服キャラA', 'キャラA(B)(制服)']);
      const split = (name: string, newNames: string[], categoryId: number | null) =>
        post('split', {
          splits: [{ name, tagIds: [hero.id], newNames }],
          newTags: newNames.map((newName) => target(newName, categoryId))
        });
      // 分類が衣装でない・括弧が無い・括弧が 2 つ・括弧の中と違う名前
      const { body } = await split('キャラA(制服)', ['制服'], null).expect(400);
      expect(body.error).toContain('「キャラA(制服)」');
      await split('制服キャラA', ['制服'], costumeId).expect(400);
      await split('キャラA(B)(制服)', ['B', '制服'], costumeId).expect(400);
      await split('キャラA(制服)', ['学生服'], costumeId).expect(400);
      expect(await db.tag.count()).toBe(1);
      expect(await db.tagAlias.count()).toBe(0);
      expect(await tagsOf(work.id)).toEqual([]);
    });

    it('見ている間に登録された名前・無くなったタグや分類があれば、何も書かずに断る', async () => {
      const hero = await db.tag.create({ data: { title: 'キャラA' } });
      const split = (tagIds: number[], newTag: object) =>
        post('split', {
          splits: [{ name: 'キャラA(制服)', tagIds, newNames: ['制服'] }],
          newTags: [newTag]
        });
      await split([999999], target('制服', costumeId)).expect(404);
      await split([hero.id], target('制服', 999999)).expect(404);
      await db.tagAlias.create({ data: { name: '制服', tagId: hero.id } });
      await split([hero.id], target('制服', costumeId)).expect(409);
      expect(await db.tag.count()).toBe(1);
      expect(await db.tagAlias.count()).toBe(1);
    });

    it('分ける先が 1 つ・作るタグの指定が無い・分ける名前そのものを作るものは受け付けない', async () => {
      const [a, b] = await Promise.all(
        ['A', 'B'].map((title) => db.tag.create({ data: { title } }))
      );
      const name = 'A(B)';
      const bad = [
        { splits: [{ name, tagIds: [a.id, a.id], newNames: [] }], newTags: [] },
        { splits: [{ name, tagIds: [a.id], newNames: ['C'] }], newTags: [] },
        { splits: [{ name, tagIds: [a.id, b.id], newNames: [] }], newTags: [target('C')] },
        { splits: [{ name, tagIds: [a.id], newNames: [name] }], newTags: [target(name)] },
        {
          splits: [
            { name, tagIds: [a.id, b.id], newNames: [] },
            { name, tagIds: [b.id, a.id], newNames: [] }
          ],
          newTags: []
        }
      ];
      for (const body of bad) await post('split', body).expect(400);
      expect(await db.tagAlias.count()).toBe(0);
    });
  });
});
