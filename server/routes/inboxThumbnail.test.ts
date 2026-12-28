// @vitest-environment node
/**
 * 採録サムネイルの配信口（`GET /inbox/collected/:id/thumbnail`）の結合テスト。
 *
 * 配るのは拡張が送ってきたバイト列そのもの（保存時にマジックバイトだけ検証済み）。
 * だから **Content-Type は中身を嗅がず拡張子から固定し、nosniff を付ける**。閉じた表に無い
 * 拡張子（DB を直接書き換えた場合）を octet-stream で配らないこと、`.inbox/` がドット始まりでも
 * 配れること（`dotfiles: 'allow'`）、dataDir の外を指す値を拒否することを固定する。
 *
 * inbox.test.ts（投函と一覧）と分けてあるのは、こちらも platform / collectedMetadata を
 * deleteMany する加害側だから（同型のテストほど DB を分ける）。
 */
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import sharp from 'sharp';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { createTestDb } from '../test/createTestApp';
import { createInboxRouter } from './inbox';
import { stubAuth } from '../test/stubAuth';
import { errorHandler } from '../middleware/errorHandler';

// platform / collectedMetadata を deleteMany するため専用 numbered DB を使う
const db = createTestDb('test135.db');
// 実 data/ を指すとユーザーの実データを触るため隔離する
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-inbox-thumb-'));

const PLATFORM = 'テストプラットフォーム'.normalize('NFC');

function buildApp(role = 'admin') {
  const app = express();
  // 本番と同じ上限（サムネイルを base64 で運ぶため。inbox.test.ts と同じ理由）
  app.use(express.json({ limit: '2mb' }));
  app.use(stubAuth({ role }));
  app.use('/api', createInboxRouter(db, dataDir));
  app.use(errorHandler);
  return app;
}

const app = buildApp();
const userApp = buildApp('user');

type Format = 'png' | 'jpeg' | 'webp' | 'gif';

/** 実際にデコードできる最小の画像（8x8 単色）。マジックバイトの検証を通すため sharp で作る */
async function makeImage(format: Format): Promise<Buffer> {
  const base = sharp({
    create: { width: 8, height: 8, channels: 3, background: { r: 10, g: 120, b: 200 } }
  });
  if (format === 'png') return base.png().toBuffer();
  if (format === 'webp') return base.webp().toBuffer();
  if (format === 'jpeg') return base.jpeg().toBuffer();
  return base.gif().toBuffer();
}

/** 投函して採録 id を返す。thumbnail を渡せばサムネイル付き */
async function collect(externalId: string, thumbnail?: Buffer): Promise<number> {
  const res = await request(app)
    .post('/api/inbox/collected')
    .send({
      platform: PLATFORM,
      externalId,
      url: `https://example.com/work/${externalId}`,
      moduleVersion: 3,
      collectedAt: '2026-08-23T01:02:03.000Z',
      missing: [],
      payload: { title: `採録 ${externalId}`, creators: [], tagNames: [] },
      ...(thumbnail ? { thumbnail: thumbnail.toString('base64') } : {})
    });
  expect(res.status).toBe(201);
  return res.body.id as number;
}

/** supertest は image/* を既定ではパースしないので、生のバイト列を Buffer に集める */
function binaryParser(r: NodeJS.ReadableStream, cb: (err: Error | null, body: Buffer) => void) {
  const chunks: Buffer[] = [];
  r.on('data', (chunk: Buffer) => chunks.push(chunk));
  r.on('end', () => cb(null, Buffer.concat(chunks)));
}

const fetchThumb = (id: number | string, from = app) =>
  request(from)
    .get(`/api/inbox/collected/${id}/thumbnail`)
    .buffer(true)
    .parse(binaryParser as never);

const thumbnailPathOf = async (id: number): Promise<string> => {
  const row = await db.collectedMetadata.findUniqueOrThrow({ where: { id } });
  expect(row.thumbnailPath).not.toBeNull();
  return row.thumbnailPath as string;
};

const setThumbnailPath = (id: number, thumbnailPath: string) =>
  db.collectedMetadata.update({ where: { id }, data: { thumbnailPath } });

beforeEach(async () => {
  await db.collectedMetadata.deleteMany();
  await db.platform.deleteMany();
  await db.platform.create({ data: { name: PLATFORM } });
});

afterAll(async () => {
  await db.$disconnect();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

describe('GET /api/inbox/collected/:id/thumbnail', () => {
  it('投函した PNG が 200 で返り、Content-Type は image/png、nosniff と no-cache が付く', async () => {
    const id = await collect('X0001', await makeImage('png'));

    const res = await fetchThumb(id);

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('image/png');
    // 中身を嗅がせない。拡張が送ってきたバイト列をそのまま配るので、型は表で固定する
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['cache-control']).toBe('no-cache');
  });

  it.each<Format>(['jpeg', 'webp', 'gif'])(
    '%s は保存時の形式判定 → 拡張子 → Content-Type の往復が閉じている',
    async (format) => {
      const id = await collect('X0001', await makeImage(format));

      const res = await fetchThumb(id);

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toBe(`image/${format}`);
      expect(await thumbnailPathOf(id)).toMatch(new RegExp(`\\.${format}$`));
    }
  );

  it('ボディは保存したバイト列と一致する（.inbox/ はドット始まり。dotfiles: allow が効いている証拠）', async () => {
    // `dotfiles` の既定（ignore）だと express は `.inbox` を含むパスを黙って 404 にする
    const png = await makeImage('png');
    const id = await collect('X0001', png);

    const res = await fetchThumb(id);

    expect(res.status).toBe(200);
    expect(Buffer.isBuffer(res.body)).toBe(true);
    expect(Buffer.compare(res.body as Buffer, png)).toBe(0);
    expect(res.headers['content-length']).toBe(String(png.length));
  });

  it('thumbnailPath が null の採録は 404', async () => {
    const id = await collect('NO-THUMB');

    const res = await fetchThumb(id);

    expect(res.status).toBe(404);
  });

  it('DB に thumbnailPath はあるが実ファイルが無ければ 404（500 にしない）', async () => {
    const id = await collect('X0001', await makeImage('png'));
    fs.unlinkSync(path.join(dataDir, await thumbnailPathOf(id)));

    const res = await fetchThumb(id);

    expect(res.status).toBe(404);
  });

  it('拡張子が閉じた表に無い（.svg）と 404 で、octet-stream でも svg でも配らない', async () => {
    // 保存側は svg を受けないので、この状態は DB の直接書き換えでしか起きない。
    // 実ファイルまで用意して「ファイルが無いから 404」ではなく「型が決められないから 404」を見る
    const id = await collect('X0001', await makeImage('png'));
    const svgPath = '.inbox/thumbnails/tampered.svg';
    fs.writeFileSync(
      path.join(dataDir, svgPath),
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'
    );
    await setThumbnailPath(id, svgPath);

    const res = await fetchThumb(id);

    expect(res.status).toBe(404);
    expect(res.headers['content-type']).not.toMatch(/svg|octet-stream/);
  });

  it('thumbnailPath が dataDir の外を指すと 400（DB 改竄をファイルの読み出しより前で止める）', async () => {
    const id = await collect('X0001', await makeImage('png'));
    await setThumbnailPath(id, '../../etc/passwd');

    const res = await fetchThumb(id);

    expect(res.status).toBe(400);
  });

  it('存在しない id / 数値でない id は 404', async () => {
    expect((await fetchThumb(999999)).status).toBe(404);
    expect((await fetchThumb('abc')).status).toBe(404);
  });

  it('role=user は 403（ルータ先頭の requireAdmin。存在する行でも 404 に化けない）', async () => {
    const id = await collect('X0001', await makeImage('png'));

    const res = await fetchThumb(id, userApp);

    expect(res.status).toBe(403);
  });
});
