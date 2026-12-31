// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, afterAll, vi } from 'vitest';
import request from 'supertest';
import express from 'express';
import * as fs from 'fs';
import * as os from 'os';
import path from 'path';
import sharp from 'sharp';
import { ZipArchive } from 'archiver';
import { createTestDb } from '../../test/createTestApp';
import { errorHandler } from '../../middleware/errorHandler';
import { stubAuth } from '../../test/stubAuth';
import { BackgroundTaskRegistry } from '../../helpers/backgroundTasks/taskRegistry';
import { groupImportUnits, type ImportUnitKind } from '../../helpers/folderImport/groupImportUnits';
import { unitColumns } from '../../helpers/folderImport/importItemRows';
import { scanImportFiles } from '../../helpers/folderImport/scanImportFiles';
import { createFolderImportRouter } from './index';

// 採録・走査を無条件 deleteMany するため専用 numbered DB（test288）
const db = createTestDb('test288.db');
let base: string;
let importDir: string;
let app: express.Application;
let siteId: number;
let png: Buffer;

beforeEach(async () => {
  base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ta-import-detail-')));
  importDir = path.join(base, 'import');
  fs.mkdirSync(importDir);
  fs.mkdirSync(path.join(base, 'data'));
  await db.folderImportScan.deleteMany();
  await db.collectedMetadata.deleteMany();
  await db.platform.deleteMany();
  siteId = (await db.platform.create({ data: { name: 'サイト', type: 'purchase' } })).id;
  png = await sharp({ create: { width: 900, height: 600, channels: 3, background: '#888' } })
    .png()
    .toBuffer();
  app = express();
  app.use(stubAuth());
  app.use(
    '/api',
    createFolderImportRouter({
      db,
      dataDir: path.join(base, 'data'),
      importDir,
      registry: new BackgroundTaskRegistry()
    })
  );
  app.use(errorHandler);
});
afterEach(() => fs.rmSync(base, { recursive: true, force: true }));
afterAll(async () => {
  await db.$disconnect();
});

function put(relPath: string, body: string | Buffer = 'x') {
  const abs = path.join(importDir, relPath);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, body);
}
async function putZip(relPath: string, names: string[]) {
  const abs = path.join(importDir, relPath);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  await new Promise<void>((resolve, reject) => {
    const out = fs.createWriteStream(abs);
    const archive = new ZipArchive({ zlib: { level: 0 } });
    out.on('close', () => resolve());
    archive.on('error', reject);
    archive.pipe(out);
    for (const name of names) archive.append(png, { name });
    archive.finalize();
  });
}
/** いまの移行元を走査した形で保存し、件の id を返す */
async function save(unit: ImportUnitKind, contentTypeId = 'image', platformId = siteId) {
  const scan = await db.folderImportScan.create({
    data: { rootPath: '', contentTypeId, route: 'purchase', platformId, unit, status: 'ready' }
  });
  const { files } = await scanImportFiles(importDir, '');
  const { units } = groupImportUnits(files, { unit, contentTypeId, resolveKnownId: () => null });
  const ids: number[] = [];
  for (const found of units) {
    const matchKind = found.parsed.externalId === null ? 'none' : 'waiting';
    const row = await db.folderImportItem.create({
      data: { scanId: scan.id, ...unitColumns(found, null), matchKind }
    });
    ids.push(row.id);
  }
  return ids;
}
const get = (url: string) => request(app).get(`/api/folder-import/${url}`);

describe('GET /folder-import/items/:id', () => {
  it('ファイルの一覧（ページ順）と、見本画像の数を返す', async () => {
    for (const n of [10, 2, 1, 3, 4]) put(`夜空/${n}.png`, png);
    const [id] = await save('folder');
    const res = await get(`items/${id}`);
    expect(res.body.item).toMatchObject({ id, name: '夜空' });
    expect(res.body.files.map((f: { name: string }) => f.name)).toEqual([
      '1.png',
      '2.png',
      '3.png',
      '4.png',
      '10.png'
    ]);
    expect(res.body).toMatchObject({ unchanged: true, sampleCount: 4 });
  });

  it('走査の後に変わっていれば、そう返す', async () => {
    put('夜空/1.png', png);
    const [id] = await save('folder');
    put('夜空/2.png', png);
    expect((await get(`items/${id}`)).body.unchanged).toBe(false);
  });

  it('無い件は 404', async () => {
    expect((await get('items/999999')).status).toBe(404);
  });
});

describe('GET /folder-import/items/:id/samples/:index', () => {
  it('画像を縮めて返す', async () => {
    put('夜空/1.png', png);
    const [id] = await save('folder');
    const res = await get(`items/${id}/samples/0`);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('image/webp');
    expect(await sharp(res.body).metadata()).toMatchObject({ width: 320 });
    expect((await get(`items/${id}/samples/1`)).status).toBe(404);
  });

  it('書庫は中の画像を見せる', async () => {
    await putZip('夜空.cbz', ['1.png', '2.png']);
    const [id] = await save('file', 'manga');
    expect((await get(`items/${id}`)).body.sampleCount).toBe(2);
    expect((await get(`items/${id}/samples/1`)).status).toBe(200);
  });

  it('壊れた画像・画像でないものは 404（500 にしない）', async () => {
    put('夜空/1.png', '壊れている');
    const [id] = await save('folder');
    expect((await get(`items/${id}/samples/0`)).status).toBe(404);
  });

  it('壊れた書庫でも詳細は開ける（見本なし）', async () => {
    put('夜空.cbz', '壊れている');
    const [id] = await save('file', 'manga');
    expect((await get(`items/${id}`)).body).toMatchObject({ sampleCount: 0, unchanged: true });
  });
});

// 1 件送るたびに呼ばれるので、数万件・1 フォルダに数万枚でも重くしない
describe('1 件を開くときの手間', () => {
  it('走査のときのままなら、採録と作品の全件は読まず、見本はフォルダを読み直さない', async () => {
    for (const n of [0, 1]) put(`まとめ/98765432_p${n}.png`, png);
    const [id] = await save('id');
    const targets = vi.spyOn(db.collectedMetadata, 'findMany');
    const readdir = vi.spyOn(fs.promises, 'readdir');
    try {
      expect((await get(`items/${id}`)).body).toMatchObject({ unchanged: true, sampleCount: 2 });
      // 表示のために id や (platformId, externalId) で引くのは構わない。全件を引かないこと
      const wide = targets.mock.calls.filter(
        ([args]) =>
          args?.where?.id === undefined &&
          (args?.where?.platformId === undefined || args.where.externalId === undefined)
      );
      expect(wide).toEqual([]);
      const before = readdir.mock.calls.length;
      expect((await get(`items/${id}/samples/0`)).status).toBe(200);
      expect((await get(`items/${id}/samples/1`)).status).toBe(200);
      expect(readdir.mock.calls.length).toBe(before);
    } finally {
      targets.mockRestore();
      readdir.mockRestore();
    }
  });

  it('見本を出した後に移行元が変われば、開き直したときに気付く', async () => {
    put('夜空/1.png', png);
    const [id] = await save('folder');
    await get(`items/${id}`);
    await get(`items/${id}/samples/0`);
    put('夜空/2.png', png);
    expect((await get(`items/${id}`)).body).toMatchObject({ unchanged: false, sampleCount: 2 });
    expect((await get(`items/${id}/samples/1`)).status).toBe(200);
  });
});

describe('GET /folder-import/waiting-ids', () => {
  const collect = (externalId: string, url: string) =>
    db.collectedMetadata.create({
      data: {
        platformId: siteId,
        externalId,
        title: 't',
        url,
        payload: '{}',
        moduleVersion: 1,
        collectedAt: new Date()
      }
    });

  it('採録待ちの ID を、採録と同じ形の URL を付けて返す', async () => {
    await collect('100', 'https://example.com/works/100.html');
    await collect('200', 'https://example.com/works/200.html');
    put('98765432_p0.png');
    put('夜空.png');
    await save('id');
    expect((await get('waiting-ids')).body).toEqual({
      rows: [{ externalId: '98765432', url: 'https://example.com/works/98765432.html' }]
    });
  });

  // 間違った URL を開かせるより、ID だけの方がよい
  it('採録の URL の形がそろわない・採録が無いときは、ID だけにする', async () => {
    put('98765432.png');
    await save('id');
    expect((await get('waiting-ids')).body.rows[0].url).toBeNull();
    await collect('100', 'https://example.com/a/100');
    await collect('200', 'https://example.com/b/200');
    expect((await get('waiting-ids')).body.rows[0].url).toBeNull();
  });
});
