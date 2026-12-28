// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import express from 'express';
import { createTestDb } from '../../test/createTestApp';
import { stubAuth, ensureTestUser, TEST_USER_ID } from '../../test/stubAuth';
import { createContentsBookmarkCarryPreviewRouter } from './bookmarkCarryPreview';

const db = createTestDb('test277.db');
const OTHER_USER = 'preview-other-user';
const HASH = { pHash64: '00ff00ff00ff00ff', pHash256: 'ab'.repeat(32) };

const app = express();
app.use(express.json());
app.use(stubAuth());
app.use('/api', createContentsBookmarkCarryPreviewRouter(db));

const post = (id: number, body: object) =>
  request(app).post(`/api/contents/${id}/bookmark-carry-preview`).send(body);

async function clean() {
  await db.contentBookmark.deleteMany();
  await db.imageMeta.deleteMany();
  await db.contentFile.deleteMany();
  await db.content.deleteMany();
}

/** p001〜p003 を持つ漫画（ハッシュあり）に、p002 / p003 のブックマーク */
async function seedManga() {
  const c = await db.content.create({ data: { title: 'm', contentTypeId: 'manga' } });
  await db.contentFile.create({ data: { contentId: c.id, fileIndex: 0, fileName: 'content.cbz' } });
  for (const [i, name] of ['p001.png', 'p002.png', 'p003.png'].entries()) {
    await db.imageMeta.create({
      data: {
        contentId: c.id,
        fileIndex: 0,
        entryIndex: i,
        filePath: 'content.cbz',
        fileName: name,
        ...HASH
      }
    });
  }
  const mk = (userId: string, name: string) =>
    db.contentBookmark.create({
      data: {
        contentId: c.id,
        userId,
        fileIndex: 0,
        positionStart: 1,
        filePath: 'content.cbz',
        fileName: name
      }
    });
  return {
    id: c.id,
    p2: await mk(TEST_USER_ID, 'p002.png'),
    p3: await mk(TEST_USER_ID, 'p003.png'),
    other: await mk(OTHER_USER, 'p003.png')
  };
}

beforeEach(async () => {
  await clean();
  await ensureTestUser(db);
  await ensureTestUser(db, OTHER_USER, 'user');
  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: '漫画' },
    update: {}
  });
});
afterEach(clean);

describe('POST /contents/:id/bookmark-carry-preview', () => {
  it('keep でページを消すと、消えるものと絵で照合するものに分かれる。何も書かない', async () => {
    const m = await seedManga();
    const res = await post(m.id, {
      slots: [
        {
          contentId: m.id,
          keep: [
            { fileIndex: 0, entryName: 'p001.png' },
            { fileIndex: 0, entryName: 'p003.png' }
          ],
          newFiles: [{ name: 'x.png' }]
        }
      ]
    });
    expect(res.status).toBe(200);
    // p002 は名前では当たらないが x.png が絵の候補。p003 は残す
    expect(
      res.body.items.map((i: { bookmarkId: number; outcome: string }) => [i.bookmarkId, i.outcome])
    ).toEqual([[m.p2.id, 'match']]);
    expect(res.body.items[0].reason).toBe('hash_candidate');
    expect(res.body.counts).toEqual({ keep: 1, match: 1, delete: 0 });
    expect(res.body.others).toEqual({ keep: 1, match: 0, delete: 0 });
    expect(await db.contentBookmark.count()).toBe(3);
  });

  it('相手になる新しいページが無ければ消える（全部消して何も足さない）', async () => {
    const m = await seedManga();
    const res = await post(m.id, {
      slots: [{ contentId: m.id, keep: [], newFiles: [] }]
    });
    expect(res.body.items.map((i: { outcome: string }) => i.outcome)).toEqual(['delete', 'delete']);
    expect(res.body.counts).toEqual({ keep: 0, match: 0, delete: 2 });
  });

  it('通常経路（keep なし）で画像だけ上げ直すと、古いページは新しい名前に置き換わる', async () => {
    const m = await seedManga();
    const res = await post(m.id, {
      slots: [{ contentId: m.id, keep: null, newFiles: [{ name: 'p003.png' }] }]
    });
    expect(res.body.counts).toEqual({ keep: 1, match: 0, delete: 1 });
  });

  it('新しいファイルも keep も無いスロットは何も変えないので空の結果', async () => {
    const m = await seedManga();
    const res = await post(m.id, { slots: [{ contentId: m.id, keep: null, newFiles: [] }] });
    expect(res.body).toEqual({
      items: [],
      counts: { keep: 0, match: 0, delete: 0 },
      others: { keep: 0, match: 0, delete: 0 }
    });
  });

  it('不正な body は 400、無い作品は 404、他の作品のスロットは 400', async () => {
    const m = await seedManga();
    expect((await post(m.id, { slots: [] })).status).toBe(400);
    expect(
      (await post(m.id + 999, { slots: [{ contentId: m.id, keep: null, newFiles: [] }] })).status
    ).toBe(404);
    const other = await db.content.create({ data: { title: 'o', contentTypeId: 'manga' } });
    const res = await post(m.id, { slots: [{ contentId: other.id, keep: [], newFiles: [] }] });
    expect(res.status).toBe(400);
  });
});
