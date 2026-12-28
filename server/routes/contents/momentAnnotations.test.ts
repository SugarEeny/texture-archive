// @vitest-environment node
/**
 * MomentAnnotations ルートのテスト（動画/音声/小説コンテンツ）
 * - GET /api/contents/:id/moment-annotations  — 一覧取得
 * - PUT /api/contents/:id/moment-annotations/:fileIndex/:positionMs — 保存（upsert）
 *   - score のみ / tags のみ / 両方 / クリアで行削除
 *   - 複数ファイルの独立したキー管理（fileIndex 別）
 *   - tag name による自動作成
 *   - score 範囲外・不正パラメータのバリデーション
 *   - 注釈を持たない種別（manga）: GET は空配列・PUT は 400 ゲート / audio・voice は 200
 */
import { describe, it, expect, beforeEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import { stubAuth } from '../../test/stubAuth';
import path from 'path';
import { createDb } from '../../helpers/prismaClient';
import { createContentsMomentAnnotationsRouter } from './momentAnnotations';

const testDbPath = path.resolve(__dirname, '../../../prisma/test17.db');
const db = createDb(`file:${testDbPath}`);

const app = express();
app.use(express.json());
app.use(stubAuth());
app.use('/api', createContentsMomentAnnotationsRouter(db));

let videoId: number;
let mangaId: number;
let novelId: number;
let audioId: number;
let voiceId: number;

beforeEach(async () => {
  await db.contentAnnotationTag.deleteMany();
  await db.contentAnnotation.deleteMany();
  await db.tag.deleteMany();
  await db.contentFile.deleteMany();
  await db.contentPurchase.deleteMany();
  await db.content.deleteMany();

  await db.contentType.upsert({
    where: { id: 'video' },
    create: { id: 'video', name: '動画' },
    update: {}
  });
  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: '漫画' },
    update: {}
  });
  await db.contentType.upsert({
    where: { id: 'novel' },
    create: { id: 'novel', name: '小説' },
    update: {}
  });
  await db.contentType.upsert({
    where: { id: 'audio' },
    create: { id: 'audio', name: '音声' },
    update: {}
  });
  await db.contentType.upsert({
    where: { id: 'voice' },
    create: { id: 'voice', name: 'ボイス' },
    update: {}
  });

  const video = await db.content.create({
    data: { title: 'テスト動画', contentTypeId: 'video', path: 'test/video1' }
  });
  videoId = video.id;
  await db.contentFile.create({
    data: { contentId: videoId, fileIndex: 0, fileName: 'video.mp4', length: 1024 }
  });

  const manga = await db.content.create({
    data: { title: 'テスト漫画', contentTypeId: 'manga', path: 'test/manga1' }
  });
  mangaId = manga.id;

  const novel = await db.content.create({
    data: { title: 'テスト小説', contentTypeId: 'novel', path: 'test/novel1' }
  });
  novelId = novel.id;
  await db.contentFile.create({
    data: { contentId: novelId, fileIndex: 0, fileName: '本文.txt', length: null }
  });

  const audio = await db.content.create({
    data: { title: 'テストアルバム', contentTypeId: 'audio', path: 'test/audio1' }
  });
  audioId = audio.id;
  await db.contentFile.create({
    data: { contentId: audioId, fileIndex: 0, fileName: 'track1.mp3', length: 2048 }
  });

  const voice = await db.content.create({
    data: { title: 'テストボイス', contentTypeId: 'voice', path: 'test/voice1' }
  });
  voiceId = voice.id;
  await db.contentFile.create({
    data: { contentId: voiceId, fileIndex: 0, fileName: 'voice1.mp3', length: 2048 }
  });
});

describe('GET /api/contents/:id/moment-annotations', () => {
  it('注釈が無い場合は空配列を返す', async () => {
    const res = await request(app).get(`/api/contents/${videoId}/moment-annotations`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it('注釈があれば fileIndex / positionMs / score / tags を返す', async () => {
    const ann = await db.contentAnnotation.create({
      data: { contentId: videoId, fileIndex: 0, entryIndex: 5000, score: 4 }
    });
    const tag = await db.tag.create({ data: { title: 'お気に入り' } });
    await db.contentAnnotationTag.create({ data: { annotationId: ann.id, tagId: tag.id } });

    const res = await request(app).get(`/api/contents/${videoId}/moment-annotations`);
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].fileIndex).toBe(0);
    expect(res.body[0].positionMs).toBe(5000);
    expect(res.body[0].score).toBe(4);
    expect(res.body[0].tags).toHaveLength(1);
    expect(res.body[0].tags[0].title).toBe('お気に入り');
  });

  it('複数ファイルの注釈を全件返す', async () => {
    await db.contentAnnotation.createMany({
      data: [
        { contentId: videoId, fileIndex: 0, entryIndex: 1000, score: 3 },
        { contentId: videoId, fileIndex: 1, entryIndex: 2000, score: 5 }
      ]
    });

    const res = await request(app).get(`/api/contents/${videoId}/moment-annotations`);
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
  });

  it('注釈を持たない種別（manga）は空配列（ビューアーは種別が分かる前に先読みするので 400 にしない）', async () => {
    const res = await request(app).get(`/api/contents/${mangaId}/moment-annotations`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it('audio / voice も取得できる（音声のしおりに評価・タグを付けるため）', async () => {
    const audioRes = await request(app).get(`/api/contents/${audioId}/moment-annotations`);
    expect(audioRes.status).toBe(200);
    expect(audioRes.body).toEqual([]);

    const voiceRes = await request(app).get(`/api/contents/${voiceId}/moment-annotations`);
    expect(voiceRes.status).toBe(200);
    expect(voiceRes.body).toEqual([]);
  });

  it('存在しないコンテンツは 404', async () => {
    const res = await request(app).get('/api/contents/9999/moment-annotations');
    expect(res.status).toBe(404);
  });
});

describe('PUT /api/contents/:id/moment-annotations/:fileIndex/:positionMs', () => {
  it('score のみ指定で新規作成', async () => {
    const res = await request(app)
      .put(`/api/contents/${videoId}/moment-annotations/0/3000`)
      .send({ score: 5 });
    expect(res.status).toBe(200);
    expect(res.body.fileIndex).toBe(0);
    expect(res.body.positionMs).toBe(3000);
    expect(res.body.score).toBe(5);
    expect(res.body.tags).toEqual([]);
  });

  it('tags のみ指定で新規作成（name から自動作成）', async () => {
    const res = await request(app)
      .put(`/api/contents/${videoId}/moment-annotations/0/1500`)
      .send({ tags: [{ name: '自動タグ' }] });
    expect(res.status).toBe(200);
    expect(res.body.tags).toHaveLength(1);
    expect(res.body.tags[0].title).toBe('自動タグ');

    const tag = await db.tag.findFirst({ where: { title: '自動タグ' } });
    expect(tag).not.toBeNull();
  });

  it('既存注釈を更新（score 変更）', async () => {
    await request(app).put(`/api/contents/${videoId}/moment-annotations/0/3000`).send({ score: 3 });
    const res = await request(app)
      .put(`/api/contents/${videoId}/moment-annotations/0/3000`)
      .send({ score: 5 });
    expect(res.status).toBe(200);
    expect(res.body.score).toBe(5);

    const count = await db.contentAnnotation.count({ where: { contentId: videoId } });
    expect(count).toBe(1);
  });

  it('score=null & tags=[] でクリア → 行が削除される', async () => {
    await request(app).put(`/api/contents/${videoId}/moment-annotations/0/3000`).send({ score: 3 });
    const res = await request(app)
      .put(`/api/contents/${videoId}/moment-annotations/0/3000`)
      .send({ score: null, tags: [] });
    expect(res.status).toBe(200);

    const count = await db.contentAnnotation.count({ where: { contentId: videoId } });
    expect(count).toBe(0);
  });

  it('異なる positionMs はそれぞれ独立した行になる', async () => {
    await request(app).put(`/api/contents/${videoId}/moment-annotations/0/1000`).send({ score: 3 });
    await request(app).put(`/api/contents/${videoId}/moment-annotations/0/2000`).send({ score: 5 });

    const count = await db.contentAnnotation.count({ where: { contentId: videoId } });
    expect(count).toBe(2);
  });

  it('異なる fileIndex はそれぞれ独立した行になる', async () => {
    await request(app).put(`/api/contents/${videoId}/moment-annotations/0/1000`).send({ score: 3 });
    await request(app).put(`/api/contents/${videoId}/moment-annotations/1/1000`).send({ score: 4 });

    const count = await db.contentAnnotation.count({ where: { contentId: videoId } });
    expect(count).toBe(2);
  });

  it('audio / voice でも保存できる（再生位置を entryIndex として使う）', async () => {
    const audioRes = await request(app)
      .put(`/api/contents/${audioId}/moment-annotations/0/72000`)
      .send({ score: 4 });
    expect(audioRes.status).toBe(200);
    expect(audioRes.body.score).toBe(4);
    expect(audioRes.body.positionMs).toBe(72000);

    const voiceRes = await request(app)
      .put(`/api/contents/${voiceId}/moment-annotations/0/24000`)
      .send({ score: 5, tags: [{ name: 'サビ' }] });
    expect(voiceRes.status).toBe(200);
    expect(voiceRes.body.tags).toHaveLength(1);
    expect(voiceRes.body.tags[0].title).toBe('サビ');
  });

  it('score が範囲外（6）は 400', async () => {
    const res = await request(app)
      .put(`/api/contents/${videoId}/moment-annotations/0/1000`)
      .send({ score: 6 });
    expect(res.status).toBe(400);
  });

  it('positionMs が負は 400', async () => {
    const res = await request(app)
      .put(`/api/contents/${videoId}/moment-annotations/0/-1`)
      .send({ score: 3 });
    expect(res.status).toBe(400);
  });

  it('fileIndex が負は 400', async () => {
    const res = await request(app)
      .put(`/api/contents/${videoId}/moment-annotations/-1/1000`)
      .send({ score: 3 });
    expect(res.status).toBe(400);
  });

  it('注釈を持たない種別（manga）は 400', async () => {
    const res = await request(app)
      .put(`/api/contents/${mangaId}/moment-annotations/0/1000`)
      .send({ score: 3 });
    expect(res.status).toBe(400);
  });

  it('存在しないコンテンツは 404', async () => {
    const res = await request(app)
      .put('/api/contents/9999/moment-annotations/0/1000')
      .send({ score: 3 });
    expect(res.status).toBe(404);
  });

  it('novel で PUT できる（positionMs は文字オフセットとして使用）', async () => {
    const res = await request(app)
      .put(`/api/contents/${novelId}/moment-annotations/0/1234`)
      .send({ score: 4, tags: [{ name: '名場面' }] });
    expect(res.status).toBe(200);
    expect(res.body.fileIndex).toBe(0);
    expect(res.body.positionMs).toBe(1234);
    expect(res.body.score).toBe(4);
    expect(res.body.tags).toHaveLength(1);

    // filePath アンカーは novel でも ContentFile.fileName から設定される
    const ann = await db.contentAnnotation.findFirst({ where: { contentId: novelId } });
    expect(ann?.filePath).toBe('本文.txt');
  });

  it('novel で GET できる', async () => {
    await db.contentAnnotation.create({
      data: { contentId: novelId, fileIndex: 0, entryIndex: 5678, score: 5 }
    });
    const res = await request(app).get(`/api/contents/${novelId}/moment-annotations`);
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].positionMs).toBe(5678);
    expect(res.body[0].score).toBe(5);
  });

  it('新規作成時に filePath が ContentFile.fileName から設定される', async () => {
    const res = await request(app)
      .put(`/api/contents/${videoId}/moment-annotations/0/5000`)
      .send({ score: 3 });
    expect(res.status).toBe(200);

    const ann = await db.contentAnnotation.findFirst({ where: { contentId: videoId } });
    // contentFile fileIndex=0 の fileName = 'video.mp4' がセットされているはず
    expect(ann?.filePath).toBe('video.mp4');
    expect(ann?.fileName).toBeNull();
  });
});

describe('曲単体の注釈（/:fileIndex/file → entryIndex=null）', () => {
  const put = (id: number, fi: number, key: string, body: object) =>
    request(app).put(`/api/contents/${id}/moment-annotations/${fi}/${key}`).send(body);

  it('PUT /0/file で保存し、GET は positionMs:null で返す', async () => {
    const res = await put(audioId, 0, 'file', { score: 4, tags: [{ name: '好き' }] });
    expect(res.status).toBe(200);
    expect(res.body.positionMs).toBeNull();
    expect(res.body.score).toBe(4);

    const row = await db.contentAnnotation.findFirst({ where: { contentId: audioId } });
    expect(row?.entryIndex).toBeNull();
    expect(row?.filePath).toBe('track1.mp3');

    const list = await request(app).get(`/api/contents/${audioId}/moment-annotations`);
    expect(list.body).toHaveLength(1);
    expect(list.body[0]).toMatchObject({ fileIndex: 0, positionMs: null, score: 4 });
    expect(list.body[0].tags).toHaveLength(1);
  });

  it('2 回 PUT しても 1 行のまま更新される', async () => {
    await put(audioId, 0, 'file', { score: 2 });
    await put(audioId, 0, 'file', { score: 5 });
    const rows = await db.contentAnnotation.findMany({ where: { contentId: audioId } });
    expect(rows).toHaveLength(1);
    expect(rows[0]?.score).toBe(5);
  });

  it('空にすると行が消える', async () => {
    await put(audioId, 0, 'file', { score: 3 });
    const res = await put(audioId, 0, 'file', { score: null, tags: [] });
    expect(res.status).toBe(200);
    expect(res.body.positionMs).toBeNull();
    expect(await db.contentAnnotation.count({ where: { contentId: audioId } })).toBe(0);
  });

  it('0 ms の注釈とは別物', async () => {
    await put(audioId, 0, '0', { score: 1 });
    await put(audioId, 0, 'file', { score: 5 });
    const list = await request(app).get(`/api/contents/${audioId}/moment-annotations`);
    expect(list.body).toHaveLength(2);
    const byPos = new Map(
      list.body.map((a: { positionMs: number | null; score: number }) => [a.positionMs, a.score])
    );
    expect(byPos.get(0)).toBe(1);
    expect(byPos.get(null)).toBe(5);
    // 0 ms 側を消しても曲単体は残る
    await put(audioId, 0, '0', { score: null, tags: [] });
    expect(await db.contentAnnotation.count({ where: { contentId: audioId } })).toBe(1);
  });

  it('キーが数字でも file でもなければ 400', async () => {
    expect((await put(audioId, 0, 'abc', { score: 1 })).status).toBe(400);
  });
});
