// @vitest-environment node
import { describe, it, expect, beforeAll, beforeEach, afterEach } from 'vitest';
import express from 'express';
import type { Express } from 'express';
import request from 'supertest';
import { createTestDb } from '../../test/createTestApp';
import { stubAuth, ensureTestUser } from '../../test/stubAuth';
import { createContentsPlayQueueRouter } from './playQueue';
import { flattenPlayableTracks } from './playQueue';

/**
 * 「今の絞り込み結果を再生」の展開。**専用 test123.db**（content を無条件 deleteMany するため）。
 */
const db = createTestDb('test123.db');

const USER = 'pq-user';

function buildApp(allowedMaturityIds: string[] | null = null, role = 'user'): Express {
  const app = express();
  app.use(express.json());
  app.use(stubAuth({ id: USER, role, allowedMaturityIds, allowUnrated: true }));
  app.use('/api', createContentsPlayQueueRouter(db));
  return app;
}

let app: Express;
let adminApp: Express;
let restrictedApp: Express;

interface TrackDto {
  contentId: number;
  fileIndex: number;
  kind: string;
  contentTitle: string;
}

async function cleanup() {
  // 実体の貸し借り（fileSourceContentId）は FK で物理削除を止めるので、先にリンクを外す
  await db.content.updateMany({ data: { fileSourceContentId: null } });
  await db.content.deleteMany();
}

/** 再生できる作品を1件作る。files は fileIndex 0..n-1 */
async function seed(
  title: string,
  opts: {
    type?: string;
    files?: number;
    path?: string | null;
    rating?: string | null;
    deleted?: boolean;
    borrowFrom?: number;
    unnamedFiles?: boolean;
    originalNames?: (string | null)[];
  } = {}
) {
  const files = opts.files ?? 1;
  const content = await db.content.create({
    data: {
      title,
      contentTypeId: opts.type ?? 'audio',
      path: opts.path === undefined ? `/data/${title}` : opts.path,
      maturityRatingId: opts.rating ?? null,
      deletedAt: opts.deleted ? new Date() : null,
      fileSourceContentId: opts.borrowFrom ?? null
    }
  });
  await db.contentFile.createMany({
    data: Array.from({ length: files }, (_, i) => ({
      contentId: content.id,
      fileIndex: i,
      fileName: opts.unnamedFiles ? null : `${String(i + 1).padStart(2, '0')}.mp3`,
      length: 60000 + i,
      originalName: opts.originalNames?.[i] ?? null
    }))
  });
  return content;
}

beforeAll(async () => {
  await ensureTestUser(db, USER, 'user');
  for (const [id, name] of [
    ['audio', '音声'],
    ['voice', 'ボイス'],
    ['video', '動画'],
    ['manga', '漫画']
  ]) {
    await db.contentType.upsert({ where: { id }, create: { id, name }, update: {} });
  }
  for (const [id, name] of [
    ['general', '全年齢'],
    ['r18', 'R18']
  ]) {
    await db.maturityRating.upsert({ where: { id }, create: { id, name }, update: {} });
  }
  app = buildApp();
  adminApp = buildApp(null, 'admin');
  restrictedApp = buildApp(['general']);
});

beforeEach(cleanup);
afterEach(cleanup);

describe('flattenPlayableTracks', () => {
  const row = (id: number, files: number) => ({
    id,
    title: `作品${id}`,
    contentTypeId: 'audio',
    thumbnailPath: null,
    updatedAt: new Date('2026-08-30T00:00:00.000Z'),
    contentFiles: Array.from({ length: files }, (_, i) => ({
      fileIndex: i,
      fileName: `${i}.mp3`,
      length: 1000,
      trackTitle: null,
      trackArtist: null,
      albumName: null,
      originalName: i === 0 ? '元.mp3' : null
    }))
  });

  it('トラックに originalName を載せる（無ければ null）', () => {
    const { tracks } = flattenPlayableTracks([row(1, 2)], 10);
    expect(tracks.map((t) => t.originalName)).toEqual(['元.mp3', null]);
  });

  /**
   * 上限は**作品数ではなくトラック数**。take:500 を content に掛けると、
   * 1作品30トラックの音声作品が並んだ場合 15,000 トラックになる。
   */
  it('トラック数で打ち切り truncated を立てる', () => {
    const { tracks, truncated } = flattenPlayableTracks([row(1, 30), row(2, 30)], 40);
    expect(tracks).toHaveLength(40);
    expect(truncated).toBe(true);
    // 打ち切りは作品の途中でも起きる
    expect(tracks[39]).toMatchObject({ contentId: 2, fileIndex: 9 });
  });

  it('上限内なら truncated は false', () => {
    const { tracks, truncated } = flattenPlayableTracks([row(1, 3)], 40);
    expect(tracks).toHaveLength(3);
    expect(truncated).toBe(false);
  });

  it('kind を contentTypeId から決める', () => {
    const audio = flattenPlayableTracks([row(1, 1)], 10).tracks[0];
    expect(audio.kind).toBe('audio');
    const video = flattenPlayableTracks([{ ...row(2, 1), contentTypeId: 'video' }], 10).tracks[0];
    expect(video.kind).toBe('video');
  });

  it('version は updatedAt の ISO 文字列（キャッシュバスト用）', () => {
    expect(flattenPlayableTracks([row(1, 1)], 10).tracks[0].version).toBe(
      '2026-08-30T00:00:00.000Z'
    );
  });
});

describe('GET /api/contents/play-queue', () => {
  it('音声作品のトラックを fileIndex 順に展開する', async () => {
    await seed('アルバム', { files: 3 });
    const res = await request(app).get('/api/contents/play-queue');
    expect(res.status).toBe(200);
    expect(res.body.tracks.map((t: TrackDto) => t.fileIndex)).toEqual([0, 1, 2]);
    expect(res.body.truncated).toBe(false);
  });

  it('DB の originalName がトラックに載る', async () => {
    await seed('アルバム', { files: 2, originalNames: ['intro.mp3', null] });
    const res = await request(app).get('/api/contents/play-queue');
    expect(res.body.tracks.map((t: { originalName: string | null }) => t.originalName)).toEqual([
      'intro.mp3',
      null
    ]);
  });

  it('voice も対象に含む', async () => {
    await seed('ボイス', { type: 'voice' });
    const res = await request(app).get('/api/contents/play-queue');
    expect(res.body.tracks).toHaveLength(1);
  });

  // 音声と動画は1本のキューに混ざる（装置の振り分けはフロントが kind で決める）
  it('動画も対象に含む', async () => {
    await seed('動画', { type: 'video' });
    const res = await request(app).get('/api/contents/play-queue');
    expect(res.body.tracks).toHaveLength(1);
    expect(res.body.tracks[0].kind).toBe('video');
  });

  it('再生できない形式（漫画）は落ちる', async () => {
    await seed('漫画', { type: 'manga' });
    expect((await request(app).get('/api/contents/play-queue')).body.tracks).toEqual([]);
  });

  it('未アップロード（path が null）は落ちる', async () => {
    await seed('未アップ', { path: null });
    expect((await request(app).get('/api/contents/play-queue')).body.tracks).toEqual([]);
  });

  /**
   * 実体の貸し借り（duplicates の applyFileSource）は借り手の ContentFile 行を全削除するが
   * **Content.path は null にしない**。path だけで判定すると、ファイルが1件も無い作品が
   * キューへ入って再生時に 404 になる。
   */
  it('実体の借り手（fileSourceContentId あり）は落ちる', async () => {
    const lender = await seed('貸し手');
    await seed('借り手', { borrowFrom: lender.id });
    const res = await request(app).get('/api/contents/play-queue');
    expect(res.body.tracks.map((t: TrackDto) => t.contentTitle)).toEqual(['貸し手']);
  });

  it('fileName が null のファイルしか無い作品は落ちる', async () => {
    await seed('名無し', { unnamedFiles: true });
    expect((await request(app).get('/api/contents/play-queue')).body.tracks).toEqual([]);
  });

  it('論理削除済みは落ちる', async () => {
    await seed('削除済み', { deleted: true });
    expect((await request(app).get('/api/contents/play-queue')).body.tracks).toEqual([]);
  });

  it('絞り込み条件が効く（ct=voice）', async () => {
    await seed('音声', { type: 'audio' });
    await seed('ボイス', { type: 'voice' });
    const res = await request(app).get('/api/contents/play-queue?ct=voice');
    expect(res.body.tracks.map((t: TrackDto) => t.contentTitle)).toEqual(['ボイス']);
  });

  it('sort で並びが変わる（画面の並びと再生順を一致させる）', async () => {
    await seed('A');
    await seed('B');
    const asc = await request(app).get('/api/contents/play-queue?sort=title:asc');
    expect(asc.body.tracks.map((t: TrackDto) => t.contentTitle)).toEqual(['A', 'B']);
    const desc = await request(app).get('/api/contents/play-queue?sort=title:desc');
    expect(desc.body.tracks.map((t: TrackDto) => t.contentTitle)).toEqual(['B', 'A']);
  });

  /**
   * 制限ユーザーのキューに制限作品が並ぶと、実ファイルは createContentAccessGuard が
   * 404 を返すので「並ぶのに全部再生できない」状態になる。
   */
  it('視聴制限のあるユーザーには制限作品が出ない', async () => {
    await seed('全年齢', { rating: 'general' });
    await seed('R18', { rating: 'r18' });
    expect((await request(adminApp).get('/api/contents/play-queue')).body.tracks).toHaveLength(2);
    const res = await request(restrictedApp).get('/api/contents/play-queue');
    expect(res.body.tracks.map((t: TrackDto) => t.contentTitle)).toEqual(['全年齢']);
  });

  // 削除済みを再生する意味が無く、一覧側の assertTrashReadable を複製しないと
  // 非 admin がここから削除済みを列挙できてしまう
  it('trash=true は 400', async () => {
    expect((await request(app).get('/api/contents/play-queue?trash=true')).status).toBe(400);
    expect((await request(adminApp).get('/api/contents/play-queue?trash=true')).status).toBe(400);
  });

  it('1件も無ければ空配列と truncated=false', async () => {
    const res = await request(app).get('/api/contents/play-queue');
    expect(res.body).toEqual({ tracks: [], truncated: false, limit: 500 });
  });

  /**
   * `/contents/play-queue` を detail の `/contents/:id` より後に mount すると
   * :id='play-queue' として解釈され parseInt→NaN で壊れる。
   */
  it('play-queue は :id ルートに食われない', async () => {
    const res = await request(app).get('/api/contents/play-queue');
    expect(res.status).toBe(200);
    expect(res.body).toHaveProperty('tracks');
  });
});

describe('GET /api/contents/play-queue?ids=', () => {
  it('ids で渡された順に返す（DB の並びや sort と無関係）', async () => {
    const a = await seed('A');
    const b = await seed('B');
    const c = await seed('C');
    const res = await request(app).get(`/api/contents/play-queue?ids=${c.id},${a.id},${b.id}`);
    expect(res.status).toBe(200);
    expect(res.body.tracks.map((t: TrackDto) => t.contentTitle)).toEqual(['C', 'A', 'B']);
  });

  it('重複した id は最初の出現だけ残す', async () => {
    const a = await seed('A');
    const b = await seed('B');
    const res = await request(app).get(`/api/contents/play-queue?ids=${a.id},${b.id},${a.id}`);
    expect(res.body.tracks.map((t: TrackDto) => t.contentTitle)).toEqual(['A', 'B']);
  });

  it('再生できない作品（漫画）は除外される', async () => {
    const audio = await seed('音声');
    const manga = await seed('漫画', { type: 'manga' });
    const res = await request(app).get(`/api/contents/play-queue?ids=${manga.id},${audio.id}`);
    expect(res.body.tracks.map((t: TrackDto) => t.contentTitle)).toEqual(['音声']);
  });

  it('視聴制限で見えない作品は除外される', async () => {
    const general = await seed('全年齢', { rating: 'general' });
    const r18 = await seed('R18', { rating: 'r18' });
    const res = await request(restrictedApp).get(
      `/api/contents/play-queue?ids=${r18.id},${general.id}`
    );
    expect(res.body.tracks.map((t: TrackDto) => t.contentTitle)).toEqual(['全年齢']);
  });

  it('他の絞り込みクエリ（ct）を同時に付けても無視される', async () => {
    const audio = await seed('音声', { type: 'audio' });
    const res = await request(app).get(`/api/contents/play-queue?ids=${audio.id}&ct=voice`);
    expect(res.body.tracks.map((t: TrackDto) => t.contentTitle)).toEqual(['音声']);
  });

  it('削除済み（ゴミ箱）の作品は除外される', async () => {
    const alive = await seed('生存');
    const deleted = await seed('削除済み', { deleted: true });
    const res = await request(app).get(`/api/contents/play-queue?ids=${deleted.id},${alive.id}`);
    expect(res.body.tracks.map((t: TrackDto) => t.contentTitle)).toEqual(['生存']);
  });

  it('空の ids は 400', async () => {
    expect((await request(app).get('/api/contents/play-queue?ids=')).status).toBe(400);
  });

  it('整数でない要素を含む ids は 400', async () => {
    expect((await request(app).get('/api/contents/play-queue?ids=1,abc,2')).status).toBe(400);
  });

  it('0 以下を含む ids は 400', async () => {
    expect((await request(app).get('/api/contents/play-queue?ids=1,0,2')).status).toBe(400);
    expect((await request(app).get('/api/contents/play-queue?ids=1,-1,2')).status).toBe(400);
  });

  it('1000 件を超える ids は 400', async () => {
    const ids = Array.from({ length: 1001 }, (_, i) => i + 1).join(',');
    expect((await request(app).get(`/api/contents/play-queue?ids=${ids}`)).status).toBe(400);
  });
});
