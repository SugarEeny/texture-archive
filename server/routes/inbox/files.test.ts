// @vitest-environment node
/**
 * 作品ファイル（束 = `CollectedFileSet`）の詳細 `GET /inbox/collected/:id/files` と、
 * 完了済み束の1件配信 `GET /inbox/collected/:id/files/:index` の結合テスト。
 *
 * 束の行とディスクの実ファイルは declareFileSet / acceptCollectedFile を通さず直接作る
 * （宣言→TUS転送→完了の一連は declareFileSet.test.ts / acceptCollectedFile.test.ts が別途カバー）。
 *
 * inbox.test.ts / inboxThumbnail.test.ts と分けてあるのは、こちらも platform /
 * collectedMetadata を deleteMany する加害側だから（同型のテストほど DB を分ける）。
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createTestDb } from '../../test/createTestApp';
import { createInboxRouter } from './index';
import { stubAuth } from '../../test/stubAuth';
import { errorHandler } from '../../middleware/errorHandler';
import { TUSD_UPLOAD_DIR_NAME } from '../../helpers/tusInfo';
import {
  markUploadStart,
  resetUploadActivityForTest
} from '../../helpers/inbox/files/uploadActivity';

// platform / collectedMetadata / content を deleteMany するため専用 numbered DB を使う
const db = createTestDb('test175.db');
// 実 data/ を指すとユーザーの実データを触るため隔離する
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-inbox-files-'));

const PLATFORM = 'テストプラットフォーム'.normalize('NFC');

function buildApp(role = 'admin') {
  const app = express();
  app.use(express.json({ limit: '2mb' }));
  app.use(stubAuth({ role }));
  app.use('/api', createInboxRouter(db, dataDir));
  app.use(errorHandler);
  return app;
}

const app = buildApp();
const userApp = buildApp('user');

/** 投函して採録 id を返す */
async function collect(externalId: string): Promise<number> {
  const res = await request(app)
    .post('/api/inbox/collected')
    .send({
      platform: PLATFORM,
      externalId,
      url: `https://example.com/work/${externalId}`,
      moduleVersion: 3,
      collectedAt: '2026-08-23T01:02:03.000Z',
      missing: [],
      payload: { title: `採録 ${externalId}`, creators: [], tagNames: [] }
    });
  expect(res.status).toBe(201);
  return res.body.id as number;
}

/** 最小の PNG（実際にデコードできなくてよい。配信は拡張子だけで Content-Type を決めるため） */
const PNG_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x01, 0x02, 0x03]);
const TXT_BYTES = Buffer.from('あらすじ本文', 'utf-8');

function setDir(setId: number): string {
  return path.join(dataDir, '.inbox/files', String(setId));
}

/** 束ディレクトリに、宣言済みの位置の実ファイルを1つ置く（保存名は acceptCollectedFile と同じ規則） */
function placeFile(setId: number, index: number, ext: string, content: Buffer): void {
  const dir = setDir(setId);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${String(index + 1).padStart(4, '0')}.${ext}`), content);
}

interface SetOptions {
  state: 'pending' | 'complete';
  kind: 'images' | 'text' | 'audio' | 'video' | 'other';
  fileCount: number;
  importedAt?: Date;
  importedContentId?: number;
  createdAt?: Date;
  /** 宣言に載せる元のページ番号（位置ごと）。省けば page の無い宣言 */
  pages?: number[];
}

/** 束の行だけを直接作る（宣言の中身は page 以外読まないので固定値でよい） */
async function createSet(collectedId: number, options: SetOptions) {
  const items = Array.from({ length: options.fileCount }, (_, index) => ({
    bytes: 100,
    sha256: 'a'.repeat(64),
    ...(options.pages === undefined ? {} : { page: options.pages[index] })
  }));
  return db.collectedFileSet.create({
    data: {
      collectedId,
      state: options.state,
      kind: options.kind,
      manifest: JSON.stringify(items),
      fileCount: options.fileCount,
      totalBytes: BigInt(100 * options.fileCount),
      collectedAt: new Date('2026-09-19T00:00:00.000Z'),
      createdAt: options.createdAt ?? new Date('2026-09-20T00:00:00.000Z'),
      completedAt: options.state === 'complete' ? new Date('2026-09-21T00:00:00.000Z') : undefined,
      importedAt: options.importedAt,
      importedContentId: options.importedContentId
    }
  });
}

beforeEach(async () => {
  resetUploadActivityForTest();
  await db.collectedMetadata.deleteMany();
  await db.priceRecord.deleteMany();
  await db.content.deleteMany();
  await db.platform.deleteMany();
  await db.platform.create({ data: { name: PLATFORM } });
  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: '漫画' },
    update: {}
  });
});

afterAll(async () => {
  await db.$disconnect();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

const detail = (id: number | string, from = app) =>
  request(from).get(`/api/inbox/collected/${id}/files`);
const serve = (id: number, index: number | string, from = app) =>
  request(from).get(`/api/inbox/collected/${id}/files/${index}`);
const destroy = (id: number, query = '', from = app) =>
  request(from).delete(`/api/inbox/collected/${id}/files${query}`);
const stage = (id: number, body: Record<string, unknown>, from = app) =>
  request(from).post(`/api/inbox/collected/${id}/files/stage`).send(body);

const createManga = () =>
  db.content.create({
    data: { title: '取り込み先の作品', contentTypeId: 'manga' },
    select: { id: true }
  });

const setExists = (setId: number) => db.collectedFileSet.findUnique({ where: { id: setId } });
const dirExists = (setId: number) => fs.existsSync(setDir(setId));

describe('GET /api/inbox/collected/:id/files', () => {
  it('complete が 2 束（audio と images）ある採録は、kind ごとの群を表示の順（images → audio）で返す', async () => {
    const id = await collect('X0300');
    const audio = await createSet(id, { state: 'complete', kind: 'audio', fileCount: 2 });
    const images = await createSet(id, { state: 'complete', kind: 'images', fileCount: 1 });
    placeFile(images.id, 0, 'png', PNG_BYTES);

    const res = await detail(id);

    expect(res.status).toBe(200);
    expect(res.body.groups.map((g: { kind: string }) => g.kind)).toEqual(['images', 'audio']);
    expect(res.body.groups[0].complete.setId).toBe(images.id);
    expect(res.body.groups[1].complete.setId).toBe(audio.id);
  });

  it('応答に代表の 1 群の古いキー（complete / pending）は無い', async () => {
    const id = await collect('X0301');
    await createSet(id, { state: 'complete', kind: 'other', fileCount: 1 });

    const res = await detail(id);

    expect(Object.keys(res.body)).toEqual(['groups']);
    expect(res.body).not.toHaveProperty('complete');
    expect(res.body).not.toHaveProperty('pending');
  });

  it('束が無い採録は groups が空', async () => {
    const id = await collect('X0001');

    const res = await detail(id);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ groups: [] });
  });

  it('受信途中の束は pending に received（揃った数）が出て、complete は null', async () => {
    const id = await collect('X0002');
    const set = await createSet(id, { state: 'pending', kind: 'images', fileCount: 3 });
    // 0 番と 2 番だけ届いている（1 番はまだ）
    placeFile(set.id, 0, 'png', PNG_BYTES);
    placeFile(set.id, 2, 'png', PNG_BYTES);

    const res = await detail(id);

    expect(res.status).toBe(200);
    expect(res.body.groups[0].complete).toBeNull();
    expect(res.body.groups[0].pending).toEqual({
      setId: set.id,
      kind: 'images',
      fileCount: 3,
      totalBytes: 300,
      createdAt: '2026-09-20T00:00:00.000Z',
      received: 2,
      // 揃った0番・2番の宣言バイト数の合計（各100バイト）。通信中の記録は無い
      receivedBytes: 200,
      active: false,
      // 作成から 24 時間以上経っている（放置 = ストレージ掃除の対象）
      stale: true
    });
  });

  // 放置の規則（24 時間）はストレージ掃除と同じ定数で、サーバーだけが持つ。画面は印を見るだけ
  it('受信途中でも作成から 24 時間未満なら stale は false', async () => {
    const id = await collect('X0002b');
    await createSet(id, {
      state: 'pending',
      kind: 'images',
      fileCount: 3,
      createdAt: new Date(Date.now() - 60 * 60_000)
    });

    const res = await detail(id);

    expect(res.body.groups[0].pending.stale).toBe(false);
  });

  it('通信中（markUploadStart）の束は 24時間以上経っていても pending.active=true・stale=false', async () => {
    const id = await collect('X0002c');
    const set = await createSet(id, {
      state: 'pending',
      kind: 'images',
      fileCount: 1,
      createdAt: new Date(Date.now() - 25 * 60 * 60_000)
    });
    markUploadStart(set.id, 'up-active', 0);

    const res = await detail(id);

    expect(res.body.groups[0].pending.active).toBe(true);
    expect(res.body.groups[0].pending.stale).toBe(false);
  });

  it('receivedBytes は揃った位置の宣言バイト数の合計 + 通信中の一時ファイルの現在サイズ', async () => {
    const id = await collect('X0002d');
    const set = await createSet(id, { state: 'pending', kind: 'images', fileCount: 3 });
    // 0番だけ揃っている（manifest 宣言どおり100バイト分として数える）
    placeFile(set.id, 0, 'png', PNG_BYTES);
    // 1番は通信中で、tusd の一時ファイルがまだ40バイトしか届いていない
    const tusdDir = path.join(dataDir, TUSD_UPLOAD_DIR_NAME);
    fs.mkdirSync(tusdDir, { recursive: true });
    fs.writeFileSync(path.join(tusdDir, 'up-partial'), Buffer.alloc(40));
    markUploadStart(set.id, 'up-partial', 1);
    // 2番は何も届いていない・通信もしていない

    const res = await detail(id);

    expect(res.body.groups[0].pending.receivedBytes).toBe(140); // 100（揃った0番の宣言）+ 40（1番の一時ファイル）
  });

  it('receivedBytes は totalBytes を超えない（宣言と実サイズがずれていても頭打ち）', async () => {
    const id = await collect('X0002e');
    const set = await createSet(id, { state: 'pending', kind: 'images', fileCount: 1 });
    const tusdDir = path.join(dataDir, TUSD_UPLOAD_DIR_NAME);
    fs.mkdirSync(tusdDir, { recursive: true });
    fs.writeFileSync(path.join(tusdDir, 'up-over'), Buffer.alloc(9999));
    markUploadStart(set.id, 'up-over', 0);

    const res = await detail(id);

    expect(res.body.groups[0].pending.receivedBytes).toBe(100); // totalBytes = 100（fileCount 1）
  });

  it('揃った位置に通信中の記録が残っていても二重計上しない（まだ揃っていない位置のみ加算）', async () => {
    const id = await collect('X0002f');
    // totalBytes（200）に余裕を持たせ、二重計上しても頭打ちで隠れないようにする
    const set = await createSet(id, { state: 'pending', kind: 'images', fileCount: 2 });
    placeFile(set.id, 0, 'png', PNG_BYTES); // 0番は既に揃っている（1番はまだ・通信もしていない）
    const tusdDir = path.join(dataDir, TUSD_UPLOAD_DIR_NAME);
    fs.mkdirSync(tusdDir, { recursive: true });
    fs.writeFileSync(path.join(tusdDir, 'up-leftover'), Buffer.alloc(40));
    markUploadStart(set.id, 'up-leftover', 0); // 揃った0番の記録が残っている想定（markUploadEnd 未着）

    const res = await detail(id);

    // 0番の宣言分（100）のみ。1番は何も届いていないので0。一時ファイルの40は二重に足さない
    expect(res.body.groups[0].pending.receivedBytes).toBe(100);
  });

  it('完了済みの束は files（index/name/bytes）が出て missing は空、complete.imported は null', async () => {
    const id = await collect('X0003');
    const set = await createSet(id, { state: 'complete', kind: 'images', fileCount: 2 });
    placeFile(set.id, 0, 'png', PNG_BYTES);
    placeFile(set.id, 1, 'png', PNG_BYTES);

    const res = await detail(id);

    expect(res.status).toBe(200);
    expect(res.body.groups[0].pending).toBeNull();
    expect(res.body.groups[0].complete).toEqual({
      setId: set.id,
      kind: 'images',
      fileCount: 2,
      totalBytes: 200,
      completedAt: '2026-09-21T00:00:00.000Z',
      imported: null,
      files: [
        { index: 0, name: '0001.png', bytes: PNG_BYTES.length },
        { index: 1, name: '0002.png', bytes: PNG_BYTES.length }
      ],
      missing: []
    });
  });

  it('完了済みでもファイルが欠けていれば missing に出る（宣言と実体のずれを検知できる）', async () => {
    const id = await collect('X0004');
    const set = await createSet(id, { state: 'complete', kind: 'images', fileCount: 2 });
    placeFile(set.id, 0, 'png', PNG_BYTES); // 1番は置かない

    const res = await detail(id);

    expect(res.body.groups[0].complete.files).toEqual([
      { index: 0, name: '0001.png', bytes: PNG_BYTES.length }
    ]);
    expect(res.body.groups[0].complete.missing).toEqual([1]);
  });

  it('宣言に page があれば files の各要素に元のページ番号が出る', async () => {
    const id = await collect('X0004P');
    const set = await createSet(id, {
      state: 'complete',
      kind: 'images',
      fileCount: 2,
      pages: [3, 5]
    });
    placeFile(set.id, 0, 'png', PNG_BYTES);
    placeFile(set.id, 1, 'png', PNG_BYTES);

    const res = await detail(id);

    expect(res.body.groups[0].complete.files).toEqual([
      { index: 0, name: '0001.png', bytes: PNG_BYTES.length, page: 3 },
      { index: 1, name: '0002.png', bytes: PNG_BYTES.length, page: 5 }
    ]);
  });

  it('取り込み済みの束は complete.imported が出て files/missing は空（実体を消してあるのでディスクは読まない）', async () => {
    const id = await collect('X0005');
    const content = await db.content.create({
      data: { title: '取り込み先の作品', contentTypeId: 'manga' },
      select: { id: true }
    });
    const importedAt = new Date('2026-09-22T00:00:00.000Z');
    const set = await createSet(id, {
      state: 'complete',
      kind: 'images',
      fileCount: 1,
      importedAt,
      importedContentId: content.id
    });
    // 取り込み後の消し忘れを模して実ファイルを置いても、応答には出ないことを見る
    placeFile(set.id, 0, 'png', PNG_BYTES);

    const res = await detail(id);

    expect(res.body.groups[0].complete).toEqual({
      setId: set.id,
      kind: 'images',
      fileCount: 1,
      totalBytes: 100,
      completedAt: '2026-09-21T00:00:00.000Z',
      imported: { contentId: content.id, at: importedAt.toISOString() },
      files: [],
      missing: []
    });
  });

  it('採録が無い / 数値でない id は 404', async () => {
    expect((await detail(999999)).status).toBe(404);
    expect((await detail('abc')).status).toBe(404);
  });

  it('role=user は 403（ルータ先頭の requireAdmin）', async () => {
    const id = await collect('X0006');

    const res = await detail(id, userApp);

    expect(res.status).toBe(403);
  });
});

describe('GET /api/inbox/collected/:id/files — groups（kind ごとの群）', () => {
  it('束のある kind だけを images, text, video, audio, other の順で groups に載せ、古い complete / pending は代表のまま', async () => {
    const id = await collect('X0400');
    const other = await createSet(id, { state: 'complete', kind: 'other', fileCount: 1 });
    placeFile(other.id, 0, 'bin', Buffer.from('x'));
    const audio = await createSet(id, { state: 'complete', kind: 'audio', fileCount: 1 });
    placeFile(audio.id, 0, 'wav', Buffer.from('wav'));
    const images = await createSet(id, { state: 'complete', kind: 'images', fileCount: 1 });
    placeFile(images.id, 0, 'png', PNG_BYTES);
    const videoPending = await createSet(id, { state: 'pending', kind: 'video', fileCount: 2 });

    const res = await detail(id);

    expect(res.status).toBe(200);
    expect(res.body.groups.map((g: { kind: string }) => g.kind)).toEqual([
      'images',
      'video',
      'audio',
      'other'
    ]);
    expect(res.body.groups[0].complete.setId).toBe(images.id);
    expect(res.body.groups[1].complete).toBeNull();
    expect(res.body.groups[1].pending).toMatchObject({
      setId: videoPending.id,
      kind: 'video',
      received: 0
    });
    expect(res.body.groups[2].complete.files).toHaveLength(1);
  });

  it('束が無ければ groups は空配列', async () => {
    const id = await collect('X0401');
    const res = await detail(id);
    expect(res.body.groups).toEqual([]);
  });

  it('files[] の originalName は names 列から付き、name（保存名）は上書きしない', async () => {
    const id = await collect('X0402');
    const set = await createSet(id, { state: 'complete', kind: 'other', fileCount: 3 });
    await db.collectedFileSet.update({
      where: { id: set.id },
      data: { names: JSON.stringify(['壁紙.zip', null, '資料.pdf']) }
    });
    placeFile(set.id, 0, 'zip', Buffer.from('a'));
    placeFile(set.id, 1, 'bin', Buffer.from('b'));
    placeFile(set.id, 2, 'pdf', Buffer.from('c'));

    const res = await detail(id);

    const files = res.body.groups[0].complete.files;
    expect(files[0]).toMatchObject({ index: 0, name: '0001.zip', originalName: '壁紙.zip' });
    expect(files[1]).toMatchObject({ index: 1, name: '0002.bin' });
    expect(files[1]).not.toHaveProperty('originalName');
    expect(files[2]).toMatchObject({ name: '0003.pdf', originalName: '資料.pdf' });
  });

  it('names 列が無い束・壊れた names は originalName 無しで返す', async () => {
    const id = await collect('X0403');
    const set = await createSet(id, { state: 'complete', kind: 'other', fileCount: 1 });
    await db.collectedFileSet.update({ where: { id: set.id }, data: { names: '{broken' } });
    placeFile(set.id, 0, 'bin', Buffer.from('a'));

    const res = await detail(id);

    expect(res.status).toBe(200);
    expect(res.body.groups[0].complete.files[0]).not.toHaveProperty('originalName');
  });
});

describe('GET /api/inbox/collected/:id/files/:index', () => {
  it('?kind= を付けるとその kind の束から配る（無ければ今どおり代表の images）', async () => {
    const id = await collect('X0410');
    const text = await createSet(id, { state: 'complete', kind: 'text', fileCount: 1 });
    placeFile(text.id, 0, 'txt', TXT_BYTES);
    const images = await createSet(id, { state: 'complete', kind: 'images', fileCount: 1 });
    placeFile(images.id, 0, 'png', PNG_BYTES);

    const byKind = await request(app).get(`/api/inbox/collected/${id}/files/0?kind=text`);
    const byDefault = await serve(id, 0);

    expect(byKind.status).toBe(200);
    expect(byKind.headers['content-type']).toBe('text/plain; charset=utf-8');
    expect(byDefault.headers['content-type']).toBe('image/png');
  });

  it('?kind= の束が無い・知らない kind・配信しない種類（other）は 404', async () => {
    const id = await collect('X0411');
    const other = await createSet(id, { state: 'complete', kind: 'other', fileCount: 1 });
    placeFile(other.id, 0, 'zip', Buffer.from('zip'));
    const get = (q: string) => request(app).get(`/api/inbox/collected/${id}/files/0${q}`);

    expect((await get('?kind=images')).status).toBe(404);
    expect((await get('?kind=movie')).status).toBe(404);
    expect((await get('?kind=other')).status).toBe(404);
  });

  // 記事プレビューの <audio> / <video> で再生するため。拡張子は acceptCollectedFile が
  // マジックバイトから決める保存名の拡張子（sniffMediaFormat）の全種
  it.each([
    ['audio', 'mp3', 'audio/mpeg'],
    ['audio', 'wav', 'audio/wav'],
    ['audio', 'flac', 'audio/flac'],
    ['audio', 'm4a', 'audio/mp4'],
    ['audio', 'ogg', 'audio/ogg'],
    ['video', 'mp4', 'video/mp4'],
    ['video', 'm4v', 'video/mp4'],
    ['video', 'mov', 'video/quicktime'],
    ['video', 'webm', 'video/webm'],
    ['video', 'mkv', 'video/x-matroska']
  ] as const)('%s の %s は Content-Type: %s で配る', async (kind, ext, contentType) => {
    const id = await collect(`X05-${ext}`);
    const set = await createSet(id, { state: 'complete', kind, fileCount: 1 });
    placeFile(set.id, 0, ext, Buffer.from('media'));

    const res = await request(app).get(`/api/inbox/collected/${id}/files/0?kind=${kind}`);

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe(contentType);
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });

  // シークは Range 要求で途中から読む。206 が返らないとブラウザが先頭から読み直す
  it('音声・動画は Range 要求に 206 で部分を返す', async () => {
    const id = await collect('X0520');
    const set = await createSet(id, { state: 'complete', kind: 'video', fileCount: 1 });
    placeFile(set.id, 0, 'mp4', Buffer.from('0123456789'));

    const res = await request(app)
      .get(`/api/inbox/collected/${id}/files/0?kind=video`)
      .set('Range', 'bytes=2-5');

    expect(res.status).toBe(206);
    expect(res.headers['content-range']).toBe('bytes 2-5/10');
    expect(Buffer.from(res.body).toString()).toBe('2345');
  });

  it('png は Content-Type: image/png・nosniff・no-cache で配る', async () => {
    const id = await collect('X0010');
    const set = await createSet(id, { state: 'complete', kind: 'images', fileCount: 1 });
    placeFile(set.id, 0, 'png', PNG_BYTES);

    const res = await serve(id, 0);

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('image/png');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['cache-control']).toBe('no-cache');
  });

  it('txt は Content-Type: text/plain; charset=utf-8 で配る', async () => {
    const id = await collect('X0011');
    const set = await createSet(id, { state: 'complete', kind: 'text', fileCount: 1 });
    placeFile(set.id, 0, 'txt', TXT_BYTES);

    const res = await serve(id, 0);

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('text/plain; charset=utf-8');
    expect(res.text).toBe(TXT_BYTES.toString('utf-8'));
  });

  it('complete が 2 束ある採録では images の束から配る', async () => {
    const id = await collect('X0310');
    const audio = await createSet(id, { state: 'complete', kind: 'audio', fileCount: 1 });
    placeFile(audio.id, 0, 'wav', Buffer.from('audio'));
    const images = await createSet(id, { state: 'complete', kind: 'images', fileCount: 1 });
    placeFile(images.id, 0, 'png', PNG_BYTES);

    const res = await serve(id, 0);

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('image/png');
  });

  it('index が範囲外（fileCount 以上 / 数値でない）なら 404', async () => {
    const id = await collect('X0012');
    const set = await createSet(id, { state: 'complete', kind: 'images', fileCount: 1 });
    placeFile(set.id, 0, 'png', PNG_BYTES);

    expect((await serve(id, 1)).status).toBe(404);
    expect((await serve(id, 'abc')).status).toBe(404);
  });

  it('宣言はあるがファイルが欠けていれば 404', async () => {
    const id = await collect('X0013');
    const set = await createSet(id, { state: 'complete', kind: 'images', fileCount: 2 });
    placeFile(set.id, 0, 'png', PNG_BYTES); // 1番は置かない

    const res = await serve(id, 1);

    expect(res.status).toBe(404);
  });

  it('取り込み済みの束からは配信しない（実体を消してある前提。404）', async () => {
    const id = await collect('X0014');
    const content = await db.content.create({
      data: { title: '取り込み先の作品', contentTypeId: 'manga' },
      select: { id: true }
    });
    const set = await createSet(id, {
      state: 'complete',
      kind: 'images',
      fileCount: 1,
      importedAt: new Date('2026-09-22T00:00:00.000Z'),
      importedContentId: content.id
    });
    placeFile(set.id, 0, 'png', PNG_BYTES); // 消し忘れがあっても配らない

    const res = await serve(id, 0);

    expect(res.status).toBe(404);
  });

  it('受信途中（pending）の束からは配信しない（404）', async () => {
    const id = await collect('X0015');
    const set = await createSet(id, { state: 'pending', kind: 'images', fileCount: 1 });
    placeFile(set.id, 0, 'png', PNG_BYTES);

    const res = await serve(id, 0);

    expect(res.status).toBe(404);
  });

  it('role=user は 403', async () => {
    const id = await collect('X0016');
    const set = await createSet(id, { state: 'complete', kind: 'images', fileCount: 1 });
    placeFile(set.id, 0, 'png', PNG_BYTES);

    const res = await serve(id, 0, userApp);

    expect(res.status).toBe(403);
  });
});

describe('DELETE /api/inbox/collected/:id/files（人が完了済みの束を捨てる）', () => {
  it('setId が一致すれば行とディレクトリが消え、204', async () => {
    const id = await collect('X0020');
    const set = await createSet(id, { state: 'complete', kind: 'images', fileCount: 1 });
    placeFile(set.id, 0, 'png', PNG_BYTES);

    const res = await destroy(id, `?setId=${set.id}`);

    expect(res.status).toBe(204);
    expect(await setExists(set.id)).toBeNull();
    expect(dirExists(set.id)).toBe(false);
  });

  it('取り込み済みの束でも消せる（行を消すと次の再投函で受け直せる。ユーザー承認済み D5）', async () => {
    const id = await collect('X0021');
    const content = await db.content.create({
      data: { title: '取り込み先の作品', contentTypeId: 'manga' },
      select: { id: true }
    });
    const set = await createSet(id, {
      state: 'complete',
      kind: 'images',
      fileCount: 1,
      importedAt: new Date('2026-09-22T00:00:00.000Z'),
      importedContentId: content.id
    });

    const res = await destroy(id, `?setId=${set.id}`);

    expect(res.status).toBe(204);
    expect(await setExists(set.id)).toBeNull();
  });

  it('setId が今の完了済み束と一致しなければ 409 で、何も消えない（入れ替わった束を誤って消さない）', async () => {
    const id = await collect('X0022');
    const set = await createSet(id, { state: 'complete', kind: 'images', fileCount: 1 });
    placeFile(set.id, 0, 'png', PNG_BYTES);

    const res = await destroy(id, `?setId=${set.id + 999}`);

    expect(res.status).toBe(409);
    expect(await setExists(set.id)).not.toBeNull();
    expect(dirExists(set.id)).toBe(true);
  });

  it('complete が 2 束ある採録でも、setId で指した束だけが消える（もう一方は残る）', async () => {
    const id = await collect('X0320');
    const images = await createSet(id, { state: 'complete', kind: 'images', fileCount: 1 });
    placeFile(images.id, 0, 'png', PNG_BYTES);
    const audio = await createSet(id, { state: 'complete', kind: 'audio', fileCount: 1 });

    const res = await destroy(id, `?setId=${audio.id}`);

    expect(res.status).toBe(204);
    expect(await setExists(audio.id)).toBeNull();
    expect(await setExists(images.id)).not.toBeNull();
    expect(dirExists(images.id)).toBe(true);
  });

  it('complete が 2 束ある採録で、どちらでもない setId は 409', async () => {
    const id = await collect('X0321');
    const a = await createSet(id, { state: 'complete', kind: 'images', fileCount: 1 });
    const b = await createSet(id, { state: 'complete', kind: 'audio', fileCount: 1 });

    const res = await destroy(id, `?setId=${a.id + b.id + 1000}`);

    expect(res.status).toBe(409);
    expect(await setExists(a.id)).not.toBeNull();
    expect(await setExists(b.id)).not.toBeNull();
  });

  it('setId が無い / 数値でなければ 400 で、何も消えない', async () => {
    const id = await collect('X0023');
    const set = await createSet(id, { state: 'complete', kind: 'images', fileCount: 1 });

    expect((await destroy(id)).status).toBe(400);
    expect((await destroy(id, '?setId=abc')).status).toBe(400);
    expect(await setExists(set.id)).not.toBeNull();
  });

  it('完了済みの束が無ければ 404（採録自体が無い場合も 404）', async () => {
    const id = await collect('X0024');

    expect((await destroy(id, '?setId=1')).status).toBe(404);
    expect((await destroy(999999, '?setId=1')).status).toBe(404);
  });

  it('受信途中（pending）の束は対象外 — setId に pending の id を渡しても消えない', async () => {
    const id = await collect('X0025');
    const pending = await createSet(id, { state: 'pending', kind: 'images', fileCount: 1 });
    placeFile(pending.id, 0, 'png', PNG_BYTES);

    const res = await destroy(id, `?setId=${pending.id}`);

    // complete が無いので 404（pending は消せる相手として探していない）
    expect(res.status).toBe(404);
    expect(await setExists(pending.id)).not.toBeNull();
    expect(dirExists(pending.id)).toBe(true);
  });

  it('role=user は 403（行も消えない）', async () => {
    const id = await collect('X0026');
    const set = await createSet(id, { state: 'complete', kind: 'images', fileCount: 1 });
    placeFile(set.id, 0, 'png', PNG_BYTES);

    const res = await destroy(id, `?setId=${set.id}`, userApp);

    expect(res.status).toBe(403);
    expect(await setExists(set.id)).not.toBeNull();
  });
});

describe('POST /api/inbox/collected/:id/files/stage（作品ファイルを staging へ置く）', () => {
  // 検証・実体操作の詳細は stageFileSet.test.ts が網羅する。ここでは HTTP の形
  // （body の検証・ヘルパーのエラーがそのまま返ること・認可）だけを見る
  it('setId・contentId・slotIndex が正しければ staging へ置かれ 200 { staged, alreadyImported: false }', async () => {
    const id = await collect('X0030');
    const set = await createSet(id, { state: 'complete', kind: 'images', fileCount: 1 });
    placeFile(set.id, 0, 'png', PNG_BYTES);
    const content = await createManga();

    const res = await stage(id, { setId: set.id, contentId: content.id, slotIndex: 0 });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ staged: 1, alreadyImported: false });
  });

  it('差分スロット（slotIndex 1）は contentTypeId で照合され、本体が画像でも audio の束を置ける。無ければ 400', async () => {
    await db.contentType.upsert({
      where: { id: 'voice' },
      create: { id: 'voice', name: 'ボイス' },
      update: {}
    });
    const id = await collect('X0032');
    const set = await createSet(id, { state: 'complete', kind: 'audio', fileCount: 1 });
    placeFile(set.id, 0, 'wav', Buffer.from('wav'));
    const content = await createManga();

    const without = await stage(id, { setId: set.id, contentId: content.id, slotIndex: 1 });
    const ok = await stage(id, {
      setId: set.id,
      contentId: content.id,
      slotIndex: 1,
      contentTypeId: 'voice'
    });

    expect(without.status).toBe(400);
    expect(ok.status).toBe(200);
    expect(ok.body).toEqual({ staged: 1, alreadyImported: false });
  });

  it('body が不正（欠け・型違い・範囲外・未知キー）なら 400', async () => {
    const id = await collect('X0031');

    expect((await stage(id, {})).status).toBe(400);
    expect((await stage(id, { setId: 'abc', contentId: 1, slotIndex: 0 })).status).toBe(400);
    expect((await stage(id, { setId: 1, contentId: 1, slotIndex: -1 })).status).toBe(400);
    expect((await stage(id, { setId: 1, contentId: 1, slotIndex: 0, extra: true })).status).toBe(
      400
    );
  });

  it('作品が無ければヘルパーの 404 がそのまま返る（stageFileSet が作品の存在を確かめている）', async () => {
    const id = await collect('X0032');
    const set = await createSet(id, { state: 'complete', kind: 'images', fileCount: 1 });
    placeFile(set.id, 0, 'png', PNG_BYTES);

    const res = await stage(id, { setId: set.id, contentId: 999999, slotIndex: 0 });

    expect(res.status).toBe(404);
  });

  it('complete が 2 束ある採録でも、setId で指した束を staging へ置ける', async () => {
    const id = await collect('X0330');
    const images = await createSet(id, { state: 'complete', kind: 'images', fileCount: 1 });
    placeFile(images.id, 0, 'png', PNG_BYTES);
    await createSet(id, { state: 'complete', kind: 'audio', fileCount: 1 });
    const manga = await createManga();

    const res = await stage(id, { setId: images.id, contentId: manga.id, slotIndex: 0 });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ staged: 1, alreadyImported: false });
  });

  it('setId が今の完了済み束と不一致ならヘルパーの 409 がそのまま返る', async () => {
    const id = await collect('X0033');
    const set = await createSet(id, { state: 'complete', kind: 'images', fileCount: 1 });
    placeFile(set.id, 0, 'png', PNG_BYTES);
    const content = await createManga();

    const res = await stage(id, { setId: set.id + 999, contentId: content.id, slotIndex: 0 });

    expect(res.status).toBe(409);
  });

  it('同じ作品へ既に取り込み済みなら 200 { staged: 0, alreadyImported: true }（再開への配慮）', async () => {
    const id = await collect('X0034');
    const content = await createManga();
    const set = await createSet(id, {
      state: 'complete',
      kind: 'images',
      fileCount: 1,
      importedAt: new Date('2026-09-22T00:00:00.000Z'),
      importedContentId: content.id
    });

    const res = await stage(id, { setId: set.id, contentId: content.id, slotIndex: 0 });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ staged: 0, alreadyImported: true });
  });

  it('別の作品へ取り込み済みなら 409 のまま', async () => {
    const id = await collect('X0035');
    const importedContent = await createManga();
    const otherContent = await createManga();
    const set = await createSet(id, {
      state: 'complete',
      kind: 'images',
      fileCount: 1,
      importedAt: new Date('2026-09-22T00:00:00.000Z'),
      importedContentId: importedContent.id
    });

    const res = await stage(id, { setId: set.id, contentId: otherContent.id, slotIndex: 0 });

    expect(res.status).toBe(409);
  });

  it('role=user は 403', async () => {
    const id = await collect('X0036');
    const set = await createSet(id, { state: 'complete', kind: 'images', fileCount: 1 });
    placeFile(set.id, 0, 'png', PNG_BYTES);
    const content = await createManga();

    const res = await stage(id, { setId: set.id, contentId: content.id, slotIndex: 0 }, userApp);

    expect(res.status).toBe(403);
  });
});
