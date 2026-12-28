// @vitest-environment node
/**
 * 実体ファイルの中継口（`POST/HEAD/PATCH/DELETE /api/inbox/uploads`、
 * `DELETE /api/inbox/collected/:id/pending-files`）の結合テスト。
 *
 * tusd は起動せず、代わりにローカルの http サーバーを立てて「受けたメソッド・パス・
 * ヘッダ」を記録する（POST には 201 + Location を返す）。フックの振り分け（post-finish で
 * acceptCollectedFile を呼ぶ経路）は次段（A5b）なので、ここでは中継そのものだけを見る。
 */
import { describe, it, expect, beforeEach, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import http from 'http';
import type { AddressInfo } from 'net';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createDb } from '../../helpers/prismaClient';
import { createInboxUploadsRouter } from './uploads';
import { stubAuth } from '../../test/stubAuth';
import { errorHandler } from '../../middleware/errorHandler';
import { fileSetDir } from '../../helpers/inbox/files/fileSetPaths';
import {
  markUploadStart,
  isFileSetActive,
  activeUploadsOf,
  resetUploadActivityForTest
} from '../../helpers/inbox/files/uploadActivity';
import { TUSD_UPLOAD_DIR_NAME } from '../../helpers/tusInfo';

interface RecordedCall {
  method: string;
  url: string;
  headers: http.IncomingHttpHeaders;
}

/** tusd の代わり。POST には Location 付きで 201 を返し、他は 200 を返す */
function createFakeTusd(): Promise<{ server: http.Server; port: number; calls: RecordedCall[] }> {
  const calls: RecordedCall[] = [];
  const server = http.createServer((req, res) => {
    req.resume(); // ボディを読み捨てないと 'end' が来ない
    req.on('end', () => {
      calls.push({ method: req.method ?? '', url: req.url ?? '', headers: req.headers });
      if (req.method === 'POST') {
        res.writeHead(201, { Location: 'http://tusd.internal/api/upload/abc123' });
      } else {
        res.writeHead(200);
      }
      res.end();
    });
  });
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () =>
      resolve({ server, port: (server.address() as AddressInfo).port, calls })
    );
  });
}

const b64 = (v: string) => Buffer.from(v, 'utf8').toString('base64');
const uploadMetadata = (pairs: Record<string, string>) =>
  Object.entries(pairs)
    .map(([k, v]) => `${k} ${b64(v)}`)
    .join(',');

const db = createDb(`file:${path.resolve(__dirname, '../../../prisma/test172.db')}`);
let dataDir: string;
let tusd: { server: http.Server; port: number; calls: RecordedCall[] };
let app: express.Application;

let platformId = 0;
let seq = 0;

async function createCollected(): Promise<number> {
  seq += 1;
  const externalId = `UP-${seq}`;
  const row = await db.collectedMetadata.create({
    data: {
      platformId,
      externalId,
      url: `https://example.test/${externalId}`,
      payload: JSON.stringify({ title: '採録', creators: [], tagNames: [] }),
      missing: '[]',
      moduleVersion: 1,
      collectedAt: new Date('2026-09-23T00:00:00.000Z')
    },
    select: { id: true }
  });
  return row.id;
}

/** manifest 1件（bytes/sha256）の pending 束を作る */
async function createPendingSet(collectedId: number, bytes: number): Promise<number> {
  const row = await db.collectedFileSet.create({
    data: {
      collectedId,
      state: 'pending',
      kind: 'images',
      manifest: JSON.stringify([{ bytes, sha256: 'a'.repeat(64) }]),
      fileCount: 1,
      totalBytes: BigInt(bytes),
      collectedAt: new Date('2026-09-23T00:00:00.000Z')
    },
    select: { id: true }
  });
  return row.id;
}

function writeInfoFile(uploadId: string, metaData: Record<string, string>) {
  const dir = path.join(dataDir, TUSD_UPLOAD_DIR_NAME);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(
    path.join(dir, `${uploadId}.info`),
    JSON.stringify({ ID: uploadId, MetaData: metaData })
  );
}

beforeAll(async () => {
  tusd = await createFakeTusd();
});

afterAll(async () => {
  await db.$disconnect();
  await new Promise((resolve) => tusd.server.close(resolve));
});

beforeEach(async () => {
  tusd.calls.length = 0;
  resetUploadActivityForTest();
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-inbox-uploads-'));

  await db.collectedFileSet.deleteMany();
  await db.collectedMetadata.deleteMany();
  await db.platform.deleteMany();
  const platform = await db.platform.create({ data: { name: '実体ファイル中継テスト' } });
  platformId = platform.id;

  app = express();
  app.use(stubAuth());
  app.use('/api', createInboxUploadsRouter(db, dataDir, `http://127.0.0.1:${tusd.port}`));
  app.use(errorHandler);
});

describe('POST /api/inbox/uploads（作成）', () => {
  it('正しい setId/index/length は tusd へ中継され、Upload-Metadata が作り直される', async () => {
    const collectedId = await createCollected();
    const setId = await createPendingSet(collectedId, 100);

    const res = await request(app)
      .post('/api/inbox/uploads')
      .set('Upload-Length', '100')
      .set(
        'Upload-Metadata',
        uploadMetadata({ setId: String(setId), index: '0', contentId: '999' })
      )
      .send();

    expect(res.status).toBe(201);
    // Location は自分の口のパスへ書き換わる（tusd 自身のホストは漏れない）
    expect(res.headers.location).toBe('/api/inbox/uploads/abc123');

    expect(tusd.calls).toHaveLength(1);
    const call = tusd.calls[0]!;
    expect(call.method).toBe('POST');
    expect(call.url).toBe('/api/upload'); // /api/inbox/uploads → /api/upload に書き換わる

    const metaRaw = call.headers['upload-metadata'];
    const decoded = Object.fromEntries(
      String(metaRaw)
        .split(',')
        .map((p) => {
          const [k, v] = p.split(' ');
          return [k, Buffer.from(v ?? '', 'base64').toString('utf8')];
        })
    );
    // 作り直された2キーだけ。contentId は拡張が混ぜても届かない
    expect(decoded).toEqual({ inboxSetId: String(setId), inboxIndex: '0' });
  });

  it.each([
    [
      'Upload-Metadata に setId/index が無い',
      { 'Upload-Length': '100', 'Upload-Metadata': uploadMetadata({ foo: 'bar' }) }
    ],
    [
      'index が非数値',
      { 'Upload-Length': '100', 'Upload-Metadata': uploadMetadata({ setId: '1', index: 'x' }) }
    ],
    ['Upload-Defer-Length が付いている', { 'Upload-Defer-Length': '1' }]
  ])('%s は 400 で中継されない', async (_label, headers) => {
    let req = request(app).post('/api/inbox/uploads');
    for (const [k, v] of Object.entries(headers)) req = req.set(k, v);
    const res = await req.send();

    expect(res.status).toBe(400);
    expect(tusd.calls).toHaveLength(0);
  });

  it('Upload-Length が manifest の bytes と不一致なら 400 で中継されない', async () => {
    const collectedId = await createCollected();
    const setId = await createPendingSet(collectedId, 100);

    const res = await request(app)
      .post('/api/inbox/uploads')
      .set('Upload-Length', '999')
      .set('Upload-Metadata', uploadMetadata({ setId: String(setId), index: '0' }))
      .send();

    expect(res.status).toBe(400);
    expect(tusd.calls).toHaveLength(0);
  });

  it('束が pending でない（complete 済み）なら 409 で中継されない', async () => {
    const collectedId = await createCollected();
    const row = await db.collectedFileSet.create({
      data: {
        collectedId,
        state: 'complete',
        kind: 'images',
        manifest: JSON.stringify([{ bytes: 100, sha256: 'a'.repeat(64) }]),
        fileCount: 1,
        totalBytes: 100n,
        collectedAt: new Date('2026-09-23T00:00:00.000Z'),
        completedAt: new Date('2026-09-23T00:00:00.000Z')
      },
      select: { id: true }
    });

    const res = await request(app)
      .post('/api/inbox/uploads')
      .set('Upload-Length', '100')
      .set('Upload-Metadata', uploadMetadata({ setId: String(row.id), index: '0' }))
      .send();

    expect(res.status).toBe(409);
    expect(tusd.calls).toHaveLength(0);
  });

  it('束そのものが存在しないなら 404 で中継されない', async () => {
    const res = await request(app)
      .post('/api/inbox/uploads')
      .set('Upload-Length', '100')
      .set('Upload-Metadata', uploadMetadata({ setId: '999999', index: '0' }))
      .send();

    expect(res.status).toBe(404);
    expect(tusd.calls).toHaveLength(0);
  });

  // 1ファイルの上限・ディスクの空き判定（uploadGate）。getFreeBytes を固定値へ差し替え、
  // 実ディスクの statfs を叩かずに 413/507 の分岐を固定する
  describe('1ファイルの上限・ディスクの空き判定', () => {
    function buildAppWithDeps(getFreeBytes: (dir: string) => Promise<number | null>) {
      const a = express();
      a.use(stubAuth());
      a.use(
        '/api',
        createInboxUploadsRouter(db, dataDir, `http://127.0.0.1:${tusd.port}`, { getFreeBytes })
      );
      a.use(errorHandler);
      return a;
    }

    it('Upload-Length が既定の上限（50 GiB）を超えると 413 で中継されない', async () => {
      const collectedId = await createCollected();
      const bytes = 60 * 1024 * 1024 * 1024;
      const setId = await createPendingSet(collectedId, bytes);
      const withDeps = buildAppWithDeps(async () => 1000 * 1024 * 1024 * 1024);

      const res = await request(withDeps)
        .post('/api/inbox/uploads')
        .set('Upload-Length', String(bytes))
        .set('Upload-Metadata', uploadMetadata({ setId: String(setId), index: '0' }))
        .send();

      expect(res.status).toBe(413);
      expect(res.body).toEqual({ error: 'ファイルが大きすぎます（上限 50.0 GB）' });
      expect(tusd.calls).toHaveLength(0);
    });

    it('空きがディスク予約（既定1GiB）を差し引いて足りなければ 507 で中継されない', async () => {
      const collectedId = await createCollected();
      const bytes = 10 * 1024 * 1024 * 1024;
      const setId = await createPendingSet(collectedId, bytes);
      // 空き 2 GiB・予約 1 GiB → 使える 1 GiB。10 GiB のアップロードは足りない
      const withDeps = buildAppWithDeps(async () => 2 * 1024 * 1024 * 1024);

      const res = await request(withDeps)
        .post('/api/inbox/uploads')
        .set('Upload-Length', String(bytes))
        .set('Upload-Metadata', uploadMetadata({ setId: String(setId), index: '0' }))
        .send();

      expect(res.status).toBe(507);
      expect(res.body).toEqual({
        error: 'ディスクの空きが足りません（空き 2.0 GB / 必要 11.0 GB）'
      });
      expect(tusd.calls).toHaveLength(0);
    });

    it('statfs が使えない環境（getFreeBytes が null）では空き容量チェックを飛ばし、通れば中継する', async () => {
      const collectedId = await createCollected();
      const setId = await createPendingSet(collectedId, 100);
      const withDeps = buildAppWithDeps(async () => null);

      const res = await request(withDeps)
        .post('/api/inbox/uploads')
        .set('Upload-Length', '100')
        .set('Upload-Metadata', uploadMetadata({ setId: String(setId), index: '0' }))
        .send();

      expect(res.status).toBe(201);
      expect(tusd.calls).toHaveLength(1);
    });
  });
});

describe('HEAD/PATCH/DELETE /api/inbox/uploads/:uploadId（再開）', () => {
  it('.info に inboxSetId がある id は中継される', async () => {
    writeInfoFile('has-inbox', { inboxSetId: '1', inboxIndex: '0' });

    const res = await request(app).patch('/api/inbox/uploads/has-inbox').send();

    expect(res.status).toBe(200);
    expect(tusd.calls).toHaveLength(1);
    expect(tusd.calls[0]!.url).toBe('/api/upload/has-inbox');
  });

  it('contentId だけの .info（作品用アップロード）は 404 で中継されない', async () => {
    writeInfoFile('content-only', { contentId: '7' });

    const res = await request(app).patch('/api/inbox/uploads/content-only').send();

    expect(res.status).toBe(404);
    expect(tusd.calls).toHaveLength(0);
  });

  it('不正な id（パス区切りを含む）は 404 で中継されない', async () => {
    const res = await request(app).head('/api/inbox/uploads/..%2Fetc').send();

    expect(res.status).toBe(404);
    expect(tusd.calls).toHaveLength(0);
  });

  it('.info が無い id は 404 で中継されない', async () => {
    const res = await request(app).delete('/api/inbox/uploads/missing').send();

    expect(res.status).toBe(404);
    expect(tusd.calls).toHaveLength(0);
  });

  it('PATCH が通ると uploadActivity に記録される（束が通信中として見える）', async () => {
    writeInfoFile('patch-activity', { inboxSetId: '5', inboxIndex: '2' });

    const res = await request(app).patch('/api/inbox/uploads/patch-activity').send();

    expect(res.status).toBe(200);
    // 応答が返った直後は「最後の通信からの猶予」内なので通信中のまま見える
    expect(isFileSetActive(5)).toBe(true);
    expect(activeUploadsOf(5)).toEqual([{ uploadId: 'patch-activity', index: 2 }]);
  });

  it('DELETE（中断）が通ると、その uploadId の記録が消える', async () => {
    writeInfoFile('delete-activity', { inboxSetId: '6', inboxIndex: '0' });
    // PATCH 相当で既に記録があった状態を作っておく
    markUploadStart(6, 'delete-activity', 0);
    expect(isFileSetActive(6)).toBe(true);

    const res = await request(app).delete('/api/inbox/uploads/delete-activity').send();

    expect(res.status).toBe(200);
    expect(isFileSetActive(6)).toBe(false);
  });
});

describe('DELETE /api/inbox/collected/:id/pending-files', () => {
  it('pending の束の行とディレクトリが消える', async () => {
    const collectedId = await createCollected();
    const setId = await createPendingSet(collectedId, 100);
    const dir = fileSetDir(dataDir, setId);
    fs.mkdirSync(dir, { recursive: true });

    const res = await request(app).delete(`/api/inbox/collected/${collectedId}/pending-files`);

    expect(res.status).toBe(204);
    expect(await db.collectedFileSet.findUnique({ where: { id: setId } })).toBeNull();
    expect(fs.existsSync(dir)).toBe(false);
  });

  it('pending の束が無くても 204（冪等）', async () => {
    const collectedId = await createCollected();
    const res = await request(app).delete(`/api/inbox/collected/${collectedId}/pending-files`);
    expect(res.status).toBe(204);
  });

  it('kind の違う pending が 2 束あれば両方消え、complete は残る', async () => {
    const collectedId = await createCollected();
    const imagesPending = await createPendingSet(collectedId, 100);
    const audioPending = await db.collectedFileSet.create({
      data: {
        collectedId,
        state: 'pending',
        kind: 'audio',
        manifest: JSON.stringify([{ bytes: 100, sha256: 'b'.repeat(64) }]),
        fileCount: 1,
        totalBytes: 100n,
        collectedAt: new Date('2026-09-23T00:00:00.000Z')
      },
      select: { id: true }
    });
    const complete = await db.collectedFileSet.create({
      data: {
        collectedId,
        state: 'complete',
        kind: 'other',
        manifest: JSON.stringify([{ bytes: 100, sha256: 'c'.repeat(64) }]),
        fileCount: 1,
        totalBytes: 100n,
        collectedAt: new Date('2026-09-23T00:00:00.000Z'),
        completedAt: new Date('2026-09-23T00:00:00.000Z')
      },
      select: { id: true }
    });

    const res = await request(app).delete(`/api/inbox/collected/${collectedId}/pending-files`);

    expect(res.status).toBe(204);
    expect(await db.collectedFileSet.findUnique({ where: { id: imagesPending } })).toBeNull();
    expect(await db.collectedFileSet.findUnique({ where: { id: audioPending.id } })).toBeNull();
    expect(await db.collectedFileSet.findUnique({ where: { id: complete.id } })).not.toBeNull();
  });

  describe('?kind=', () => {
    const createSet = (collectedId: number, kind: string, state: 'pending' | 'complete') =>
      db.collectedFileSet.create({
        data: {
          collectedId,
          state,
          kind,
          manifest: JSON.stringify([{ bytes: 100, sha256: 'a'.repeat(64) }]),
          fileCount: 1,
          totalBytes: 100n,
          collectedAt: new Date('2026-09-23T00:00:00.000Z'),
          completedAt: state === 'complete' ? new Date('2026-09-23T00:00:00.000Z') : undefined
        },
        select: { id: true }
      });
    const discard = (collectedId: number, query = '') =>
      request(app).delete(`/api/inbox/collected/${collectedId}/pending-files${query}`);
    const exists = (id: number) => db.collectedFileSet.findUnique({ where: { id } });

    it('その kind の受信途中だけが消え、他の kind の受信途中と complete は残る', async () => {
      const collectedId = await createCollected();
      const audio = await createSet(collectedId, 'audio', 'pending');
      const video = await createSet(collectedId, 'video', 'pending');
      const images = await createSet(collectedId, 'images', 'complete');

      const res = await discard(collectedId, '?kind=audio');

      expect(res.status).toBe(204);
      expect(await exists(audio.id)).toBeNull();
      expect(await exists(video.id)).not.toBeNull();
      expect(await exists(images.id)).not.toBeNull();
    });

    it('kind が無ければ今までどおり全 kind の受信途中が消える', async () => {
      const collectedId = await createCollected();
      const audio = await createSet(collectedId, 'audio', 'pending');
      const video = await createSet(collectedId, 'video', 'pending');

      const res = await discard(collectedId);

      expect(res.status).toBe(204);
      expect(await exists(audio.id)).toBeNull();
      expect(await exists(video.id)).toBeNull();
    });

    it('知らない kind は 400 で、何も消えない', async () => {
      const collectedId = await createCollected();
      const audio = await createSet(collectedId, 'audio', 'pending');

      const res = await discard(collectedId, '?kind=movie');

      expect(res.status).toBe(400);
      expect(await exists(audio.id)).not.toBeNull();
    });
  });

  it('complete の束は消さない', async () => {
    const collectedId = await createCollected();
    const row = await db.collectedFileSet.create({
      data: {
        collectedId,
        state: 'complete',
        kind: 'images',
        manifest: JSON.stringify([{ bytes: 100, sha256: 'a'.repeat(64) }]),
        fileCount: 1,
        totalBytes: 100n,
        collectedAt: new Date('2026-09-23T00:00:00.000Z'),
        completedAt: new Date('2026-09-23T00:00:00.000Z')
      },
      select: { id: true }
    });

    const res = await request(app).delete(`/api/inbox/collected/${collectedId}/pending-files`);

    expect(res.status).toBe(204);
    expect(await db.collectedFileSet.findUnique({ where: { id: row.id } })).not.toBeNull();
  });
});
