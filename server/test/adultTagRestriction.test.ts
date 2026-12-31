// @vitest-environment node
/**
 * 成人向けタグ（Tag.adult）が、R18 の作品を見られないユーザーに漏れないことの縦断検証。
 *
 * 作品側の視聴制限は maturityRestriction.test.ts。こちらは「タグそのものを返す経路」を固定する。
 *
 * mount しているルータ（index.ts と同じ順序で middleware を積む）:
 *   - createTagsRouter        GET /tags・/tags/overview・/tags/:id/profile・/tags/:id/icon-candidates・
 *                             /tag-suggestions
 *   - createTagCategoriesRouter  GET /tag-categories（分類ごとのタグ数）
 *   - createContentsRouter    GET /contents/filter-redirects（統合先の to）
 *   - createMediaRouter       GET /media/tags/:id/icon
 *   - contents（上記 createContentsRouter）の GET /contents・/contents/:id・page / moment annotations
 *   - createPlaylistsRouter   GET /playlists/:id（作品のタグ）
 *   - createBookmarkListsRouter / createBookmarkListItemsRouter  GET /bookmark-lists/:id（作品のタグ）
 *   - createCarryoverCandidatesRouter  GET /carryover-candidates（引き継ぐタグ）
 *   - createStatsTagsRouter   GET /stats/tags（タグごとの利用数）
 *   - createMasterCsvRouter   GET /master-csv/tags（親の名前の列から R18 タグ名が漏れるので 404）
 *   - comic-info/preview は contents ルータ（制限ユーザーには 404）
 *
 * **タグを返す GET 経路を足したら、必ずこのファイルにケースを足すこと**
 * （制限ユーザーに R18 タグの id も title も出ない / R18 許可ユーザーと admin には adult: true で出る）。
 *
 * 書き込み経路は対象外。writeGuard が GET 以外を admin 限定にしている前提に立つため、
 * その前提（role=user の PUT /contents/:id が 403）を末尾で固定する。
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createDb } from '../helpers/prismaClient';
import { createTagsRouter } from '../routes/tags';
import { createTagCategoriesRouter } from '../routes/tagCategories';
import { createContentsRouter } from '../routes/contents';
import { createMediaRouter } from '../routes/media';
import { createStatsTagsRouter } from '../routes/stats/tags';
import { createMasterCsvRouter } from '../routes/masterCsv';
import { resetStatsCacheForTest } from '../helpers/stats/statsCache';
import { createPlaylistsRouter } from '../routes/playlists';
import { createBookmarkListsRouter } from '../routes/bookmarkLists';
import { createBookmarkListItemsRouter } from '../routes/bookmarkListItems';
import { createCarryoverCandidatesRouter } from '../routes/carryoverCandidates';
import { resetTitleIndexCacheForTest } from '../helpers/titleCarryover/titleIndexCache';
import { createAccessScope, resetAccessScopeCacheForTest } from '../middleware/accessScope';
import { createWriteGuard } from '../helpers/writeGuard';
import { errorHandler } from '../middleware/errorHandler';
import { stubAuth, ensureTestUser } from './stubAuth';

const db = createDb(`file:${path.resolve(__dirname, '../../prisma/test278.db')}`);
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-adult-tag-'));

const RESTRICTED = 'at-restricted';
const ADULT_OK = 'at-adult-ok';
const ADMIN = 'at-admin';

const buildApp = (userId: string, role: string) => {
  const app = express();
  app.use(express.json());
  app.use(stubAuth({ id: userId, username: userId, role }));
  // stubAuth の固定 scope ではなく実 DB から scope を組み立てる（本番と同じ経路）
  app.use('/api', (req, _res, next) => {
    delete req.scope;
    next();
  });
  app.use('/api', createWriteGuard());
  app.use('/api', createAccessScope(db));
  app.use('/api', createContentsRouter(db, dataDir));
  app.use('/api', createMediaRouter(db, dataDir));
  app.use('/api', createTagCategoriesRouter(db));
  app.use('/api', createTagsRouter(db, dataDir));
  app.use('/api', createPlaylistsRouter(db));
  app.use('/api', createBookmarkListsRouter(db));
  app.use('/api', createBookmarkListItemsRouter(db));
  app.use('/api', createCarryoverCandidatesRouter(db));
  app.use('/api', createStatsTagsRouter(db, dataDir));
  app.use('/api', createMasterCsvRouter(db, dataDir));
  app.use(errorHandler);
  return app;
};

let restricted: express.Application;
let adultOk: express.Application;
let admin: express.Application;

let r18: { id: number; title: string };
let plain: { id: number };
let childOfR18Primary: { id: number; title: string };
let childOfR18Extra: { id: number; title: string };
let mergedFromId: number;
let categoryId: number;
let contentId: number;
let variantId: number;
const listIds = new Map<string, { playlistId: number; bookmarkListId: number }>();
const USERS = [RESTRICTED, ADULT_OK, ADMIN];
const CONTENT_TITLE = 'ほげほげ冒険譚 第1巻';

const R18_TITLE = 'アダルト秘匿タグ';
const MERGED_TITLE = '統合前の旧タグ';

async function cleanup() {
  await db.playlistItem.deleteMany();
  await db.playlist.deleteMany();
  await db.bookmarkListItem.deleteMany();
  await db.bookmarkList.deleteMany();
  await db.contentBookmark.deleteMany();
  await db.contentAnnotationTag.deleteMany();
  await db.contentAnnotation.deleteMany();
  await db.tagRedirect.deleteMany();
  await db.contentTagAssignment.deleteMany();
  await db.tagAlias.deleteMany();
  await db.tagRelation.deleteMany();
  await db.content.deleteMany();
  await db.tag.updateMany({ data: { primaryParentId: null } });
  await db.tag.deleteMany();
  await db.tagCategory.deleteMany();
  await db.userMaturityAllow.deleteMany();
  await db.user.deleteMany();
}

beforeAll(async () => {
  resetAccessScopeCacheForTest();
  await cleanup();
  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: 'manga' },
    update: {}
  });
  for (const [id, name] of [
    ['all', '全年齢'],
    ['r18', 'R18']
  ]) {
    await db.maturityRating.upsert({ where: { id }, create: { id, name }, update: {} });
  }
  await ensureTestUser(db, RESTRICTED, 'user');
  await ensureTestUser(db, ADULT_OK, 'user');
  await ensureTestUser(db, ADMIN, 'admin');
  await db.userMaturityAllow.createMany({
    data: [
      { userId: RESTRICTED, maturityRatingId: 'all' },
      { userId: ADULT_OK, maturityRatingId: 'all' },
      { userId: ADULT_OK, maturityRatingId: 'r18' }
    ]
  });

  const cat = await db.tagCategory.create({ data: { name: '分類' } });
  categoryId = cat.id;
  const iconRel = 'tags/1/icon-0123456789ab.png';
  fs.mkdirSync(path.join(dataDir, 'tags/1'), { recursive: true });
  fs.writeFileSync(path.join(dataDir, iconRel), Buffer.from('x'));

  r18 = await db.tag.create({
    data: { title: R18_TITLE, adult: true, categoryId, iconPath: iconRel }
  });
  plain = await db.tag.create({ data: { title: '一般タグ', categoryId } });
  childOfR18Primary = await db.tag.create({
    data: { title: '主親がR18の子', primaryParentId: r18.id }
  });
  childOfR18Extra = await db.tag.create({ data: { title: '追加親がR18の子' } });
  await db.tagRelation.createMany({
    data: [
      { parentId: r18.id, childId: childOfR18Primary.id },
      { parentId: r18.id, childId: childOfR18Extra.id },
      { parentId: plain.id, childId: childOfR18Extra.id }
    ]
  });
  // 統合で消えたタグ（行は無く TagRedirect だけが残る）。R18 タグへ引き継がれている
  mergedFromId = 999001;
  await db.tagRedirect.create({
    data: { fromTagId: mergedFromId, fromTitle: MERGED_TITLE, toTagId: r18.id }
  });
  const c = await db.content.create({
    data: { title: CONTENT_TITLE, contentTypeId: 'manga', maturityRatingId: 'all' }
  });
  contentId = c.id;
  const variant = await db.content.create({
    data: {
      title: 'バリアント',
      contentTypeId: 'manga',
      maturityRatingId: 'all',
      parentContentId: contentId
    }
  });
  variantId = variant.id;
  const tagged = [r18.id, plain.id, childOfR18Primary.id];
  for (const id of [contentId, variantId]) {
    await db.contentTagAssignment.createMany({
      data: tagged.map((tagId) => ({ contentId: id, tagId }))
    });
  }
  // 注釈（ページ / 瞬間）。タグに R18 と一般の両方を付ける
  for (const entryIndex of [1, null]) {
    const ann = await db.contentAnnotation.create({
      data: { contentId, fileIndex: 0, entryIndex, score: 3 }
    });
    await db.contentAnnotationTag.createMany({
      data: [r18.id, plain.id].map((tagId) => ({ annotationId: ann.id, tagId }))
    });
  }
  for (const userId of USERS) {
    const pl = await db.playlist.create({ data: { userId, name: `pl-${userId}` } });
    await db.playlistItem.create({
      data: { playlistId: pl.id, contentId, fileIndex: 0, position: 0 }
    });
    const bm = await db.contentBookmark.create({ data: { contentId, userId } });
    const bl = await db.bookmarkList.create({ data: { userId, name: `bl-${userId}` } });
    await db.bookmarkListItem.create({ data: { listId: bl.id, bookmarkId: bm.id, position: 0 } });
    listIds.set(userId, { playlistId: pl.id, bookmarkListId: bl.id });
  }
  resetTitleIndexCacheForTest();

  restricted = buildApp(RESTRICTED, 'user');
  adultOk = buildApp(ADULT_OK, 'user');
  admin = buildApp(ADMIN, 'admin');
});

afterAll(async () => {
  resetAccessScopeCacheForTest();
  await cleanup();
  fs.rmSync(dataDir, { recursive: true, force: true });
  await db.$disconnect();
});

const text = (body: unknown) => JSON.stringify(body);
type Row = { id: number; name?: string; title?: string; adult?: boolean };
// アプリは beforeAll で作るので、it.each には名前だけ渡して実行時に引く
const VISIBLE = ['R18 許可ユーザー', 'admin'] as const;
const appOf = (name: (typeof VISIBLE)[number]) => (name === 'admin' ? admin : adultOk);

describe('GET /api/tags', () => {
  it('制限ユーザーには R18 タグを返さず、見えない親は子から消える', async () => {
    const res = await request(restricted).get('/api/tags');
    expect(res.status).toBe(200);
    expect(text(res.body)).not.toContain(R18_TITLE);
    expect(res.body.map((t: Row) => t.id)).not.toContain(r18.id);
    expect(text(res.body)).not.toContain(`"primaryParentId":${r18.id}`);
    const c1 = res.body.find((t: Row) => t.id === childOfR18Primary.id);
    expect(c1.primaryParentId).toBeNull();
    expect(c1.primaryParentTitle).toBeNull();
    const c2 = res.body.find((t: Row) => t.id === childOfR18Extra.id);
    expect(c2.parentIds).toEqual([plain.id]);
  });

  it.each(VISIBLE)('%s には adult: true で出る', async (name) => {
    const app = appOf(name);
    const res = await request(app).get('/api/tags');
    const hit = res.body.find((t: Row) => t.id === r18.id);
    expect(hit.adult).toBe(true);
    const c1 = res.body.find((t: Row) => t.id === childOfR18Primary.id);
    expect(c1.primaryParentId).toBe(r18.id);
    const c2 = res.body.find((t: Row) => t.id === childOfR18Extra.id);
    expect(c2.parentIds).toContain(r18.id);
  });
});

describe('GET /api/tags/overview', () => {
  it('制限ユーザーには出ない', async () => {
    const res = await request(restricted).get('/api/tags/overview');
    expect(res.status).toBe(200);
    expect(text(res.body)).not.toContain(R18_TITLE);
    expect(res.body.map((t: Row) => t.id)).toContain(plain.id);
  });

  it.each(VISIBLE)('%s には adult: true で出る', async (name) => {
    const app = appOf(name);
    const res = await request(app).get('/api/tags/overview');
    expect(res.body.find((t: Row) => t.id === r18.id).adult).toBe(true);
  });
});

describe('GET /api/tags/:id/profile', () => {
  it('制限ユーザーには 404（redirect も付けない）', async () => {
    const res = await request(restricted).get(`/api/tags/${r18.id}/profile`);
    expect(res.status).toBe(404);
    expect(text(res.body)).not.toContain(R18_TITLE);
  });

  it('統合で消えたタグの redirect 応答でも、見えない統合先は出さない', async () => {
    const res = await request(restricted).get(`/api/tags/${mergedFromId}/profile`);
    expect(res.status).toBe(404);
    expect(res.body.redirect).toBeUndefined();
    expect(text(res.body)).not.toContain(R18_TITLE);
  });

  it('見えるタグの parents から見えない親を除く', async () => {
    const res = await request(restricted).get(`/api/tags/${childOfR18Extra.id}/profile`);
    expect(res.status).toBe(200);
    expect(res.body.parents.map((p: Row) => p.id)).toEqual([plain.id]);
    expect(text(res.body)).not.toContain(R18_TITLE);
  });

  it.each(VISIBLE)('%s には adult: true で出て、redirect も返る', async (name) => {
    const app = appOf(name);
    const res = await request(app).get(`/api/tags/${r18.id}/profile`);
    expect(res.status).toBe(200);
    expect(res.body.adult).toBe(true);
    const merged = await request(app).get(`/api/tags/${mergedFromId}/profile`);
    expect(merged.status).toBe(404);
    expect(merged.body.redirect.to).toEqual([{ id: r18.id, title: R18_TITLE }]);
    const child = await request(app).get(`/api/tags/${childOfR18Extra.id}/profile`);
    expect(child.body.parents.map((p: Row) => p.id)).toContain(r18.id);
  });
});

describe('GET /api/tags/:id/icon-candidates', () => {
  it('制限ユーザーには 404', async () => {
    const res = await request(restricted).get(`/api/tags/${r18.id}/icon-candidates`);
    expect(res.status).toBe(404);
  });
  it.each(VISIBLE)('%s には返る', async (name) => {
    const app = appOf(name);
    const res = await request(app).get(`/api/tags/${r18.id}/icon-candidates`);
    expect(res.status).toBe(200);
  });
});

describe('GET /api/media/tags/:id/icon', () => {
  it('制限ユーザーには 404', async () => {
    expect((await request(restricted).get(`/api/media/tags/${r18.id}/icon`)).status).toBe(404);
  });
  it.each(VISIBLE)('%s には返る', async (name) => {
    const app = appOf(name);
    expect((await request(app).get(`/api/media/tags/${r18.id}/icon`)).status).toBe(200);
  });
});

describe('GET /api/tag-suggestions', () => {
  it.each(['', 'アダルト'])('制限ユーザーには出ない（q=%s）', async (q) => {
    const res = await request(restricted).get('/api/tag-suggestions').query({ q });
    expect(res.status).toBe(200);
    expect(text(res.body)).not.toContain(R18_TITLE);
  });
  it.each(VISIBLE)('%s には出る', async (name) => {
    const app = appOf(name);
    const res = await request(app).get('/api/tag-suggestions').query({ q: 'アダルト' });
    expect(res.body.map((t: Row) => t.id)).toContain(r18.id);
  });
});

describe('GET /api/tag-categories', () => {
  it('分類ごとのタグ数は見えるタグだけで数える', async () => {
    const res = await request(restricted).get('/api/tag-categories');
    expect(res.body.find((c: { id: number }) => c.id === categoryId).tagCount).toBe(1);
  });
  it.each(VISIBLE)('%s には R18 タグも数える', async (name) => {
    const app = appOf(name);
    const res = await request(app).get('/api/tag-categories');
    expect(res.body.find((c: { id: number }) => c.id === categoryId).tagCount).toBe(2);
  });
});

describe('GET /api/contents/filter-redirects', () => {
  it('制限ユーザーには見えない統合先を出さず、空の項目は丸ごと除く', async () => {
    const res = await request(restricted)
      .get('/api/contents/filter-redirects')
      .query({ tag: String(mergedFromId) });
    expect(res.status).toBe(200);
    expect(res.body.tags).toEqual([]);
    expect(text(res.body)).not.toContain(R18_TITLE);
    expect(text(res.body)).not.toContain(MERGED_TITLE);
  });
  it.each(VISIBLE)('%s には返る', async (name) => {
    const app = appOf(name);
    const res = await request(app)
      .get('/api/contents/filter-redirects')
      .query({ tag: String(mergedFromId) });
    expect(res.body.tags[0].to).toEqual([{ id: r18.id, title: R18_TITLE }]);
  });
});

// 作品のタグ（作品の視聴制限とは別。R18 タグだけが落ち、作品そのものは見える）
type TagRow = { id: number; name: string; primaryParentTitle: string | null };
const tagsOf = (rows: TagRow[]) => rows.map((t) => t.id);

describe('作品に付いたタグ', () => {
  const R18_PARENT_TITLE = R18_TITLE;

  it('一覧: 制限ユーザーには R18 タグも、見えない主たる親の名前も出ない', async () => {
    const res = await request(restricted).get('/api/contents?pageSize=100');
    expect(res.status).toBe(200);
    const item = res.body.items.find((c: { id: number }) => c.id === contentId);
    expect(item.title).toBe(CONTENT_TITLE);
    expect(tagsOf(item.tags)).toEqual(expect.arrayContaining([plain.id, childOfR18Primary.id]));
    expect(tagsOf(item.tags)).not.toContain(r18.id);
    expect(
      item.tags.find((t: TagRow) => t.id === childOfR18Primary.id).primaryParentTitle
    ).toBeNull();
    expect(text(res.body)).not.toContain(R18_PARENT_TITLE);
  });

  it.each(VISIBLE)('一覧: %s には R18 タグも親の名前も出る', async (name) => {
    const res = await request(appOf(name)).get('/api/contents?pageSize=100');
    const item = res.body.items.find((c: { id: number }) => c.id === contentId);
    expect(tagsOf(item.tags)).toContain(r18.id);
    expect(item.tags.find((t: TagRow) => t.id === childOfR18Primary.id).primaryParentTitle).toBe(
      R18_TITLE
    );
  });

  it('詳細（バリアント含む）: 制限ユーザーには出ない', async () => {
    const res = await request(restricted).get(`/api/contents/${contentId}`);
    expect(res.status).toBe(200);
    expect(tagsOf(res.body.tags)).not.toContain(r18.id);
    expect(res.body.variants ?? res.body.childVariants).toBeDefined();
    expect(text(res.body)).not.toContain(R18_TITLE);
  });

  it.each(VISIBLE)('詳細（バリアント含む）: %s には出る', async (name) => {
    const res = await request(appOf(name)).get(`/api/contents/${contentId}`);
    expect(tagsOf(res.body.tags)).toContain(r18.id);
    expect(text(res.body)).toContain(R18_TITLE);
  });

  it('プレイリスト: 制限ユーザーには出ない', async () => {
    const { playlistId } = listIds.get(RESTRICTED)!;
    const res = await request(restricted).get(`/api/playlists/${playlistId}`);
    expect(res.status).toBe(200);
    expect(res.body.contents.length).toBe(1);
    expect(text(res.body)).not.toContain(R18_TITLE);
  });

  it.each(VISIBLE)('プレイリスト: %s には出る', async (name) => {
    const { playlistId } = listIds.get(name === 'admin' ? ADMIN : ADULT_OK)!;
    const res = await request(appOf(name)).get(`/api/playlists/${playlistId}`);
    expect(text(res.body)).toContain(R18_TITLE);
  });

  it('ブックマークリスト詳細: 制限ユーザーには出ない', async () => {
    const { bookmarkListId } = listIds.get(RESTRICTED)!;
    const res = await request(restricted).get(`/api/bookmark-lists/${bookmarkListId}`);
    expect(res.status).toBe(200);
    expect(res.body.contents.length).toBe(1);
    expect(text(res.body)).not.toContain(R18_TITLE);
  });

  it.each(VISIBLE)('ブックマークリスト詳細: %s には出る', async (name) => {
    const { bookmarkListId } = listIds.get(name === 'admin' ? ADMIN : ADULT_OK)!;
    const res = await request(appOf(name)).get(`/api/bookmark-lists/${bookmarkListId}`);
    expect(text(res.body)).toContain(R18_TITLE);
  });

  it('ページ / 瞬間の注釈: 制限ユーザーには R18 タグが出ない', async () => {
    for (const kind of ['page-annotations', 'moment-annotations']) {
      const res = await request(restricted).get(`/api/contents/${contentId}/${kind}`);
      expect(res.status).toBe(200);
      expect(text(res.body)).not.toContain(R18_TITLE);
      expect(text(res.body)).not.toContain(`"id":${r18.id},`);
    }
  });

  it.each(VISIBLE)('ページの注釈: %s には出る', async (name) => {
    const res = await request(appOf(name)).get(`/api/contents/${contentId}/page-annotations`);
    expect(res.status).toBe(200);
    expect(text(res.body)).toContain(R18_TITLE);
  });

  it.each(VISIBLE)('瞬間の注釈: %s には出る', async (name) => {
    const res = await request(appOf(name)).get(`/api/contents/${contentId}/moment-annotations`);
    expect(res.status).toBe(200);
  });

  it('引き継ぎ候補: 制限ユーザーには R18 タグも親の名前も出ない', async () => {
    const res = await request(restricted)
      .get('/api/carryover-candidates')
      .query({ title: 'ほげほげ冒険譚 第2巻' });
    expect(res.status).toBe(200);
    expect(res.body.candidates.length).toBeGreaterThan(0);
    expect(text(res.body)).not.toContain(R18_TITLE);
  });

  it.each(VISIBLE)('引き継ぎ候補: %s には出る', async (name) => {
    const res = await request(appOf(name))
      .get('/api/carryover-candidates')
      .query({ title: 'ほげほげ冒険譚 第2巻' });
    expect(text(res.body)).toContain(R18_TITLE);
  });
});

// 絞り込み・検索。見えないタグでの絞り込みは「存在しないタグ」と同じ結果にする
describe('R18 タグでの絞り込み・検索', () => {
  const plainOnlyId = () => contentId; // 全作品に R18 / 一般 / 子タグが付いている
  let untaggedId: number;
  beforeAll(async () => {
    const c = await db.content.create({
      data: { title: 'タグ無し作品', contentTypeId: 'manga', maturityRatingId: 'all' }
    });
    untaggedId = c.id;
  });
  const ids = (res: { body: { items: { id: number }[] } }) => res.body.items.map((c) => c.id);
  const mergedTo = () => `${mergedFromId}`; // R18 タグへ統合された旧 id

  it('tag=R18 の id: 制限ユーザーは 0 件（存在しないタグと同じ）', async () => {
    const res = await request(restricted)
      .get('/api/contents')
      .query({ tag: String(r18.id) });
    expect(res.status).toBe(200);
    expect(ids(res)).toEqual([]);
    const ghost = await request(restricted).get('/api/contents').query({ tag: '987654' });
    expect(ids(ghost)).toEqual(ids(res));
  });

  it.each(VISIBLE)('tag=R18 の id: %s には絞り込みが効く', async (name) => {
    const res = await request(appOf(name))
      .get('/api/contents')
      .query({ tag: String(r18.id) });
    expect(ids(res)).toContain(plainOnlyId());
    expect(ids(res)).not.toContain(untaggedId);
  });

  it('notag=R18 の id: 制限ユーザーでは除外が効かない（作品は残る）', async () => {
    const res = await request(restricted)
      .get('/api/contents')
      .query({ notag: String(r18.id) });
    expect(ids(res)).toContain(plainOnlyId());
  });

  it.each(VISIBLE)('notag=R18 の id: %s には除外が効く', async (name) => {
    const res = await request(appOf(name))
      .get('/api/contents')
      .query({ notag: String(r18.id) });
    expect(ids(res)).not.toContain(plainOnlyId());
    expect(ids(res)).toContain(untaggedId);
  });

  it('R18 タグへ統合された旧 id での絞り込みも、制限ユーザーは 0 件', async () => {
    const res = await request(restricted).get('/api/contents').query({ tag: mergedTo() });
    expect(ids(res)).toEqual([]);
  });

  it.each(VISIBLE)('統合された旧 id: %s には展開されて効く', async (name) => {
    const res = await request(appOf(name)).get('/api/contents').query({ tag: mergedTo() });
    expect(ids(res)).toContain(plainOnlyId());
  });

  it('キーワード検索: 制限ユーザーは R18 タグ名に当たらない', async () => {
    const res = await request(restricted).get('/api/contents').query({ searchQuery: R18_TITLE });
    expect(ids(res)).toEqual([]);
  });

  it.each(VISIBLE)('キーワード検索: %s は R18 タグ名に当たる', async (name) => {
    const res = await request(appOf(name)).get('/api/contents').query({ searchQuery: R18_TITLE });
    expect(ids(res)).toContain(plainOnlyId());
  });

  it('count: 制限ユーザーは 0、許可ユーザーと admin は件数が出る', async () => {
    const q = { tag: String(r18.id) };
    expect((await request(restricted).get('/api/contents/count').query(q)).body.count).toBe(0);
    for (const name of VISIBLE) {
      const res = await request(appOf(name)).get('/api/contents/count').query(q);
      expect(res.body.count).toBeGreaterThan(0);
    }
  });

  it('play-queue: 制限ユーザーは R18 タグで絞れない（0 件扱い）。許可ユーザーは同じ条件で通る', async () => {
    const q = { tag: String(r18.id) };
    const hidden = await request(restricted).get('/api/contents/play-queue').query(q);
    expect(hidden.status).toBe(200);
    expect(hidden.body.tracks).toEqual([]);
    const shown = await request(adultOk).get('/api/contents/play-queue').query(q);
    expect(shown.status).toBe(200);
  });
});

describe('統計・マスタ CSV・ComicInfo', () => {
  type StatTag = { id: number; title: string };
  beforeAll(() => resetStatsCacheForTest());

  it('/stats/tags: 制限ユーザーには R18 タグの行が無く、一般タグは残る', async () => {
    const res = await request(restricted).get('/api/stats/tags');
    expect(res.status).toBe(200);
    const rows = res.body.tags as StatTag[];
    expect(rows.map((t) => t.id)).toContain(plain.id);
    expect(rows.map((t) => t.id)).not.toContain(r18.id);
    expect(text(res.body)).not.toContain(R18_TITLE);
  });

  it.each(VISIBLE)(
    '/stats/tags: %s には R18 タグの行がある（キャッシュ越しでも）',
    async (name) => {
      // 制限ユーザーが先に叩いた後でも、見える人の結果が欠けない（キャッシュに scope を入れない）
      await request(restricted).get('/api/stats/tags');
      const res = await request(appOf(name)).get('/api/stats/tags');
      expect((res.body.tags as StatTag[]).map((t) => t.id)).toContain(r18.id);
    }
  );

  it('/stats/tags: untagged の数は変えない', async () => {
    const a = await request(restricted).get('/api/stats/tags');
    const b = await request(admin).get('/api/stats/tags');
    expect(a.body.untagged).toEqual(b.body.untagged);
  });

  it('/master-csv/tags: 制限ユーザーには 404', async () => {
    const res = await request(restricted).get('/api/master-csv/tags');
    expect(res.status).toBe(404);
    expect(text(res.body)).not.toContain(R18_TITLE);
  });

  it.each(VISIBLE)('/master-csv/tags: %s には 200（R18 タグ名を含む）', async (name) => {
    const res = await request(appOf(name)).get('/api/master-csv/tags');
    expect(res.status).toBe(200);
    expect(res.text).toContain(R18_TITLE);
  });

  it('/master-csv/tags/export: 制限ユーザーには 404、見える人には 200', async () => {
    const body = { ids: [r18.id] };
    const res = await request(restricted).post('/api/master-csv/tags/export').send(body);
    expect(res.status).toBe(404);
    expect(text(res.body)).not.toContain(R18_TITLE);
    // 閲覧だけのユーザーでも、見える範囲の書き出しは使える（何も書かない POST）
    for (const name of VISIBLE) {
      const ok = await request(appOf(name)).post('/api/master-csv/tags/export').send(body);
      expect(ok.status).toBe(200);
      expect(ok.text).toContain(R18_TITLE);
    }
  });

  it('/master-csv/tag-categories: 制限ユーザーにも 200（タグ名を含まない）', async () => {
    const res = await request(restricted).get('/api/master-csv/tag-categories');
    expect(res.status).toBe(200);
    expect(res.text).not.toContain(R18_TITLE);
  });

  it('comic-info/preview: 制限ユーザーには 404', async () => {
    const res = await request(restricted).get(`/api/contents/${contentId}/comic-info/preview`);
    expect(res.status).toBe(404);
  });

  it.each(VISIBLE)('comic-info/preview: %s には 404 にならない', async (name) => {
    const res = await request(appOf(name)).get(`/api/contents/${contentId}/comic-info/preview`);
    expect(res.status).toBe(200);
  });
});

describe('書き込みの前提', () => {
  it('role=user の PUT /contents/:id は 403（writeGuard）', async () => {
    const res = await request(adultOk).put(`/api/contents/${contentId}`).send({ title: 'x' });
    expect(res.status).toBe(403);
  });
});
