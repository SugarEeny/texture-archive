// @vitest-environment node
/**
 * 作品のアップロードの中継口（`POST/HEAD/PATCH/DELETE /api/upload`）の結合テスト。
 *
 * tusd は起動せず、代わりにローカルの http サーバーを立てて「受けたメソッド・パス」を
 * 記録する（POST には 201 + Location を返す）。作り方は `server/routes/inbox/uploads.test.ts`
 * を踏襲する。
 *
 * 1ファイルの上限・ディスクの空き判定（`server/helpers/uploads/uploadGate.ts`）は
 * `deps.getFreeBytes` を固定値へ差し替えて、実ディスクの statfs を叩かずに固定する。
 */
import { describe, it, expect, beforeEach, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import http from 'http';
import type { AddressInfo } from 'net';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { errorHandler } from '../middleware/errorHandler';
import { createUploadRouter } from './upload';
import { defaultAppSettings } from '../helpers/appSettings';

interface RecordedCall {
  method: string;
  url: string;
}

const GiB = 1024 * 1024 * 1024;

/** tusd の代わり。POST には Location 付きで 201 を返し、他は 200 を返す */
function createFakeTusd(): Promise<{ server: http.Server; port: number; calls: RecordedCall[] }> {
  const calls: RecordedCall[] = [];
  const server = http.createServer((req, res) => {
    req.resume(); // ボディを読み捨てないと 'end' が来ない
    req.on('end', () => {
      calls.push({ method: req.method ?? '', url: req.url ?? '' });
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

let dataDir: string;
let tusd: { server: http.Server; port: number; calls: RecordedCall[] };

/** getFreeBytes を固定値へ差し替えたアプリを組み立てる */
function buildApp(freeBytes: number | null) {
  const app = express();
  app.use(
    '/api',
    createUploadRouter(`http://127.0.0.1:${tusd.port}`, dataDir, {
      getFreeBytes: async () => freeBytes
    })
  );
  app.use(errorHandler);
  return app;
}

beforeAll(async () => {
  tusd = await createFakeTusd();
});

afterAll(async () => {
  await new Promise((resolve) => tusd.server.close(resolve));
});

beforeEach(() => {
  tusd.calls.length = 0;
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-upload-'));
});

describe('POST /api/upload（作成）', () => {
  it('上限内・空き十分なら tusd へ中継され、Location が自分の口のパスへ書き換わる', async () => {
    const app = buildApp(100 * GiB);

    const res = await request(app)
      .post('/api/upload')
      .set('Upload-Length', String(10 * GiB))
      .send();

    expect(res.status).toBe(201);
    expect(res.headers.location).toBe('/api/upload/abc123');
    expect(tusd.calls).toEqual([{ method: 'POST', url: '/api/upload' }]);
  });

  it('Upload-Length が既定の上限（50 GiB）を超えると 413 で中継されない', async () => {
    const app = buildApp(1000 * GiB);

    const res = await request(app)
      .post('/api/upload')
      .set('Upload-Length', String(60 * GiB))
      .send();

    expect(res.status).toBe(413);
    expect(res.body).toEqual({
      error: `ファイルが大きすぎます（上限 ${(defaultAppSettings.uploads.maxFileBytes / GiB).toFixed(1)} GB）`
    });
    expect(tusd.calls).toHaveLength(0);
  });

  it('空きがディスク予約（既定1GiB）を差し引いて足りなければ 507 で中継されない', async () => {
    // 空き 2 GiB・予約 1 GiB → 使える 1 GiB。10 GiB のアップロードは足りない
    const app = buildApp(2 * GiB);

    const res = await request(app)
      .post('/api/upload')
      .set('Upload-Length', String(10 * GiB))
      .send();

    expect(res.status).toBe(507);
    expect(res.body).toEqual({
      error: 'ディスクの空きが足りません（空き 2.0 GB / 必要 11.0 GB）'
    });
    expect(tusd.calls).toHaveLength(0);
  });

  it('Upload-Defer-Length は 400 で中継されない（作品側も大きさを確かめられないため拒否）', async () => {
    const app = buildApp(100 * GiB);

    const res = await request(app).post('/api/upload').set('Upload-Defer-Length', '1').send();

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'Upload-Defer-Length はサポートしていません' });
    expect(tusd.calls).toHaveLength(0);
  });

  it('statfs が使えない環境（getFreeBytes が null）では空き容量チェックを飛ばし、上限内なら中継する', async () => {
    const app = buildApp(null);

    const res = await request(app)
      .post('/api/upload')
      .set('Upload-Length', String(10 * GiB))
      .send();

    expect(res.status).toBe(201);
    expect(tusd.calls).toHaveLength(1);
  });

  it('Upload-Length が無い作成リクエストは 400 で中継されない（上限を確かめられないため）', async () => {
    const app = buildApp(100 * GiB);

    const res = await request(app).post('/api/upload').send();

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'Upload-Length が必要です' });
    expect(tusd.calls).toHaveLength(0);
  });

  // tusd は Go の ParseInt で読むので '+…' や 2^53 超も受け付けてしまう。ここで解釈できない値を
  // 素通しすると 1 ファイルの上限を迂回できる
  it.each(['+1024', '9007199254740993', '1e3', '-1', 'abc'])(
    'Upload-Length が 10 進の安全な整数でない（%j）と 400 で中継されない',
    async (value) => {
      const app = buildApp(100 * GiB);

      const res = await request(app).post('/api/upload').set('Upload-Length', value).send();

      expect(res.status).toBe(400);
      expect(tusd.calls).toHaveLength(0);
    }
  );

  it('Upload-Concat は 400 で中継されない（部分の結合で上限を迂回できるため）', async () => {
    const app = buildApp(100 * GiB);

    const res = await request(app)
      .post('/api/upload')
      .set('Upload-Concat', 'final;/api/upload/a /api/upload/b')
      .send();

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'Upload-Concat はサポートしていません' });
    expect(tusd.calls).toHaveLength(0);
  });
});

describe('HEAD/PATCH/DELETE /api/upload/:uploadId（継続）', () => {
  it('Upload-Length を持たない継続リクエストは判定されずそのまま中継される', async () => {
    const app = buildApp(0); // 空き0でも継続リクエストは弾かれない

    const res = await request(app).patch('/api/upload/abc123').send();

    expect(res.status).toBe(200);
    expect(tusd.calls).toEqual([{ method: 'PATCH', url: '/api/upload/abc123' }]);
  });

  // supertest は送る前に URL の `..` を畳むので、生のパスのまま送る
  function sendRaw(port: number, method: string, rawPath: string): Promise<number> {
    return new Promise((resolve, reject) => {
      const req = http.request({ host: '127.0.0.1', port, method, path: rawPath }, (res) => {
        res.resume();
        res.on('end', () => resolve(res.statusCode ?? 0));
      });
      req.on('error', reject);
      req.end();
    });
  }

  it.each([
    '/api/upload/%2e%2e/outside/victim',
    '/api/upload/%2e%2e%2foutside%2fvictim',
    '/api/upload/../outside/victim',
    '/api/upload/abc%5c..%5cvictim',
    '/api/upload/abc/def',
    '/api/upload/abc.info'
  ])('アップロード ID の形でないパスは 404 で中継されない: %s', async (rawPath) => {
    const server = buildApp(0).listen(0, '127.0.0.1');
    try {
      await new Promise((resolve) => server.once('listening', resolve));
      const { port } = server.address() as AddressInfo;
      for (const method of ['HEAD', 'PATCH', 'DELETE']) {
        expect(await sendRaw(port, method, rawPath)).toBe(404);
      }
      expect(tusd.calls).toEqual([]);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });
});
