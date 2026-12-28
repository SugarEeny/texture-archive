// @vitest-environment node
import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import path from 'path';
import { createDb } from '../../helpers/prismaClient';
import { createTagsCatalogRouter } from './catalog';
import { stubAuth } from '../../test/stubAuth';
import { errorHandler } from '../../middleware/errorHandler';

// tag / content を deleteMany するため専用 numbered DB を使う
const testDbPath = path.resolve(__dirname, '../../../prisma/test192.db');
const db = createDb(`file:${testDbPath}`);

const app = express();
app.use(express.json());
app.use(stubAuth());
app.use('/api', createTagsCatalogRouter(db));
app.use(errorHandler);

async function cleanup() {
  await db.contentTagAssignment.deleteMany();
  await db.tagAlias.deleteMany();
  await db.tagRelation.deleteMany();
  await db.content.updateMany({ data: { parentContentId: null } });
  await db.content.deleteMany();
  await db.tag.updateMany({ data: { primaryParentId: null } });
  await db.tag.deleteMany();
  await db.tagCategory.deleteMany();
}

beforeAll(async () => {
  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: 'manga' },
    update: {}
  });
});
beforeEach(cleanup);
afterAll(async () => {
  await cleanup();
  await db.$disconnect();
});

const mkTag = (title: string, extra: Record<string, unknown> = {}) =>
  db.tag.create({ data: { title, ...extra } });

async function mkContent(
  title: string,
  tagIds: number[],
  opts: { thumb?: boolean; deleted?: boolean; parent?: number } = {}
) {
  const c = await db.content.create({
    data: {
      title,
      contentTypeId: 'manga',
      thumbnailPath: opts.thumb === false ? null : 'x.webp',
      deletedAt: opts.deleted ? new Date() : null,
      parentContentId: opts.parent ?? null
    }
  });
  await db.contentTagAssignment.createMany({
    data: tagIds.map((tagId) => ({ contentId: c.id, tagId }))
  });
  return c.id;
}

describe('GET /api/tags/overview', () => {
  it('作品数・代表サムネ（id 降順）・iconPath を返し、作品 0 件のタグは返さない', async () => {
    const cat = await db.tagCategory.create({ data: { name: 'cat' } });
    const a = await mkTag('A', { categoryId: cat.id, iconPath: 'tags/1/icon-aaaaaaaaaaaa.png' });
    const unused = await mkTag('未使用');
    const c1 = await mkContent('c1', [a.id]);
    const c2 = await mkContent('c2', [a.id], { thumb: false });

    const res = await request(app).get('/api/tags/overview');

    expect(res.status).toBe(200);
    expect(res.body.map((t: { id: number }) => t.id)).not.toContain(unused.id);
    const item = res.body.find((t: { id: number }) => t.id === a.id);
    expect(item).toMatchObject({
      id: a.id,
      title: 'A',
      categoryId: cat.id,
      iconPath: 'tags/1/icon-aaaaaaaaaaaa.png',
      contentCount: 2
    });
    expect(item.thumbnails.map((t: { contentId: number }) => t.contentId)).toEqual([c2, c1]);
    expect(item.thumbnails[0].thumbnailUrl).toBeNull();
    expect(item.thumbnails[1].thumbnailUrl).toBe(`/api/media/${c1}/thumbnail`);
  });

  it('削除済み・バリアント子の作品は数えない。作品数は直接付与のみ（子タグの付与は含めない）', async () => {
    const parentTag = await mkTag('親');
    const child = await mkTag('子', { primaryParentId: parentTag.id });
    const base = await mkContent('本体', [parentTag.id]);
    await mkContent('削除済み', [parentTag.id], { deleted: true });
    await mkContent('子作品', [parentTag.id], { parent: base });
    await mkContent('子タグ付き', [child.id]);

    const res = await request(app).get('/api/tags/overview');
    const item = res.body.find((t: { id: number }) => t.id === parentTag.id);
    expect(item.contentCount).toBe(1);
  });
});

describe('GET /api/tags/:id/profile', () => {
  it('title・総数・親（主の親が先頭）・別名を返す', async () => {
    const p1 = await mkTag('親1');
    const p2 = await mkTag('親2');
    const t = await mkTag('本体', { primaryParentId: p2.id });
    await db.tagRelation.createMany({
      data: [
        { parentId: p1.id, childId: t.id },
        { parentId: p2.id, childId: t.id }
      ]
    });
    await db.tagAlias.createMany({
      data: [
        { name: 'b', tagId: t.id },
        { name: 'a', tagId: t.id }
      ]
    });
    await mkContent('c', [t.id]);

    const res = await request(app).get(`/api/tags/${t.id}/profile`);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      id: t.id,
      title: '本体',
      categoryId: null,
      adult: false,
      iconPath: null,
      totalCount: 1,
      parents: [
        { id: p2.id, title: '親2' },
        { id: p1.id, title: '親1' }
      ],
      aliases: ['a', 'b']
    });
  });

  it('作品 0 件でも 200、存在しないタグは 404', async () => {
    const t = await mkTag('空');
    const res = await request(app).get(`/api/tags/${t.id}/profile`);
    expect(res.status).toBe(200);
    expect(res.body.totalCount).toBe(0);
    expect((await request(app).get('/api/tags/999999/profile')).status).toBe(404);
  });

  // 統合・分割で消えたタグの古い URL を辿れるよう、404 の本体に引き継ぎ先を載せる（1 リクエストで済ませる）
  it('統合・分割で消えたタグは 404 のまま、旧名と引き継ぎ先（title 順）を redirect で返す', async () => {
    const a = await mkTag('佐藤太郎');
    const b = await mkTag('制服');
    // 消えたタグの id はもう tags に無いので、存在しない大きな id で表す
    await db.tagRedirect.createMany({
      data: [
        { fromTagId: 900001, fromTitle: '佐藤', toTagId: a.id },
        { fromTagId: 900002, fromTitle: '佐藤太郎(制服)', toTagId: b.id },
        { fromTagId: 900002, fromTitle: '佐藤太郎(制服)', toTagId: a.id }
      ]
    });

    const merged = await request(app).get('/api/tags/900001/profile');
    expect(merged.status).toBe(404);
    expect(merged.body.redirect).toEqual({
      fromTitle: '佐藤',
      to: [{ id: a.id, title: '佐藤太郎' }]
    });

    const split = await request(app).get('/api/tags/900002/profile');
    expect(split.status).toBe(404);
    expect(split.body.redirect).toEqual({
      fromTitle: '佐藤太郎(制服)',
      to: [
        { id: a.id, title: '佐藤太郎' },
        { id: b.id, title: '制服' }
      ]
    });
  });

  it('引き継ぎ先の記録も無いタグの 404 には redirect を付けない', async () => {
    const res = await request(app).get('/api/tags/999999/profile');
    expect(res.status).toBe(404);
    expect(res.body.redirect).toBeUndefined();
  });
});

describe('GET /api/tags/:id/icon-candidates', () => {
  it('見える作品を id 降順で全件返し、サムネ無しは thumbnailUrl が null', async () => {
    const t = await mkTag('T');
    const other = await mkTag('他');
    const c1 = await mkContent('一', [t.id]);
    const c2 = await mkContent('二', [t.id], { thumb: false });
    await mkContent('別タグ', [other.id]);
    const base = await mkContent('本体', [t.id]);
    await mkContent('削除', [t.id], { deleted: true });
    await mkContent('子', [t.id], { parent: base });

    const res = await request(app).get(`/api/tags/${t.id}/icon-candidates`);

    expect(res.status).toBe(200);
    expect(res.body.total).toBe(3);
    expect(res.body.items).toEqual([
      {
        contentId: base,
        title: '本体',
        contentTypeId: 'manga',
        thumbnailUrl: `/api/media/${base}/thumbnail`
      },
      { contentId: c2, title: '二', contentTypeId: 'manga', thumbnailUrl: null },
      {
        contentId: c1,
        title: '一',
        contentTypeId: 'manga',
        thumbnailUrl: `/api/media/${c1}/thumbnail`
      }
    ]);
  });

  it('存在しないタグは 404', async () => {
    expect((await request(app).get('/api/tags/999999/icon-candidates')).status).toBe(404);
  });
});

describe('タグの adult（catalog）', () => {
  it('overview の各行と profile に adult が載る', async () => {
    const a = await mkTag('成人', { adult: true });
    const b = await mkTag('一般');
    await mkContent('c1', [a.id, b.id]);

    const ov = await request(app).get('/api/tags/overview');
    expect(ov.body.find((t: { id: number }) => t.id === a.id).adult).toBe(true);
    expect(ov.body.find((t: { id: number }) => t.id === b.id).adult).toBe(false);

    const pa = await request(app).get(`/api/tags/${a.id}/profile`);
    const pb = await request(app).get(`/api/tags/${b.id}/profile`);
    expect(pa.body.adult).toBe(true);
    expect(pb.body.adult).toBe(false);
  });
});
