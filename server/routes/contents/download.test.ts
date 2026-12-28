// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach, beforeAll, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import * as fs from 'fs/promises';
import os from 'os';
import path from 'path';
import { BlobReader, ZipReader } from '@zip.js/zip.js';
import { createDb } from '../../helpers/prismaClient';
import { createContentsRouter } from '../contents';
import { errorHandler } from '../../middleware/errorHandler';
import { stubAuth, ensureTestUser } from '../../test/stubAuth';
import { parseContentDispositionFilename } from '../../../src/utils/contentDisposition';

// content を deleteMany するため専用 numbered DB を使う
const testDbPath = path.resolve(__dirname, '../../../prisma/test51.db');
const db = createDb(`file:${testDbPath}`);

let dataDir: string;
// 制限ユーザーの検証で差し替えるため、ミドルウェアからは可変参照で読む
let auth = stubAuth();

const app = express();
app.use(express.json());
app.use((req, res, next) => auth(req, res, next));
app.use('/api', (req, res, next) => createContentsRouter(db, dataDir)(req, res, next));
app.use(errorHandler);

let rootId: number;

/** 作品ディレクトリに実ファイルを書く。戻り値は data/ 相対パス */
async function writeContentFiles(
  contentId: number,
  files: { name: string; body: string }[]
): Promise<string> {
  const relative = `contents/purchase/9/${contentId}`;
  const dir = path.join(dataDir, relative);
  await fs.mkdir(dir, { recursive: true });
  for (const f of files) await fs.writeFile(path.join(dir, f.name), f.body, 'utf8');
  return relative;
}

async function createContent(opts: {
  title: string;
  files: { name: string; body: string; originalName?: string }[];
  parentContentId?: number;
  label?: string;
  maturityRatingId?: string;
  publisherId?: number;
}): Promise<number> {
  const content = await db.content.create({
    data: {
      title: opts.title,
      contentTypeId: 'manga',
      parentContentId: opts.parentContentId ?? null,
      label: opts.label ?? null,
      maturityRatingId: opts.maturityRatingId ?? null
    }
  });
  const relative = await writeContentFiles(content.id, opts.files);
  await db.content.update({ where: { id: content.id }, data: { path: relative } });
  await db.contentFile.createMany({
    data: opts.files.map((f, i) => ({
      contentId: content.id,
      fileIndex: i,
      fileName: f.name,
      originalName: f.originalName ?? null
    }))
  });
  if (opts.publisherId) {
    await db.contentPurchase.create({
      data: { contentId: content.id, publisherId: opts.publisherId }
    });
  }
  return content.id;
}

async function readZipEntries(body: Buffer): Promise<{ name: string; text: string }[]> {
  const reader = new ZipReader(new BlobReader(new Blob([new Uint8Array(body)])));
  try {
    const results: { name: string; text: string }[] = [];
    for (const entry of await reader.getEntries()) {
      if (entry.directory) continue;
      const chunks: Uint8Array[] = [];
      await entry.getData(
        new WritableStream<Uint8Array>({
          write(chunk) {
            chunks.push(chunk);
          }
        })
      );
      results.push({
        name: entry.filename,
        text: Buffer.concat(chunks.map((c) => Buffer.from(c))).toString('utf8')
      });
    }
    return results;
  } finally {
    await reader.close();
  }
}

let publisherId: number;

beforeAll(async () => {
  dataDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ta-download-'));
});

afterAll(async () => {
  await fs.rm(dataDir, { recursive: true, force: true });
});

beforeEach(async () => {
  auth = stubAuth();
  await ensureTestUser(db);
  await db.contentFile.deleteMany();
  await db.contentPurchase.deleteMany();
  await db.content.deleteMany();
  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: '漫画' },
    update: {}
  });
  await db.maturityRating.upsert({
    where: { id: 'r18' },
    create: { id: 'r18', name: 'R18' },
    update: {}
  });
  const publisher = await db.publisher.upsert({
    where: { name: 'サークル名' },
    create: { name: 'サークル名' },
    update: {}
  });
  publisherId = publisher.id;
  rootId = await createContent({
    title: '作品タイトル',
    files: [{ name: 'content.cbz', body: 'CBZ-BODY' }],
    publisherId
  });
});

afterEach(async () => {
  await db.contentFile.deleteMany();
  await db.contentPurchase.deleteMany();
  await db.content.deleteMany();
});

describe('GET /api/contents/:id/download', () => {
  it('単一ファイル作品は原本をそのまま返す', async () => {
    const res = await request(app).get(`/api/contents/${rootId}/download`).responseType('blob');

    expect(res.status).toBe(200);
    expect((res.body as Buffer).toString('utf8')).toBe('CBZ-BODY');
  });

  it('単一ファイルは作家名とタイトルにリネームして返す', async () => {
    const res = await request(app).get(`/api/contents/${rootId}/download`);

    expect(parseContentDispositionFilename(res.headers['content-disposition'])).toBe(
      '[サークル名] 作品タイトル.cbz'
    );
  });

  it('単一ファイルは Range に対応する', async () => {
    const res = await request(app)
      .get(`/api/contents/${rootId}/download`)
      .set('Range', 'bytes=0-2')
      .responseType('blob');

    expect(res.status).toBe(206);
    expect((res.body as Buffer).toString('utf8')).toBe('CBZ');
  });

  it('複数ファイル作品は zip にまとめて返す', async () => {
    const id = await createContent({
      title: '音声作品',
      files: [
        { name: '01.mp3', body: 'ONE' },
        { name: '02.mp3', body: 'TWO' }
      ],
      publisherId
    });

    const res = await request(app).get(`/api/contents/${id}/download`).responseType('blob');

    expect(res.status).toBe(200);
    expect(await readZipEntries(res.body as Buffer)).toEqual([
      { name: '[サークル名] 音声作品/01.mp3', text: 'ONE' },
      { name: '[サークル名] 音声作品/02.mp3', text: 'TWO' }
    ]);
  });

  it('zip でも Content-Length が実バイト数と一致する', async () => {
    const id = await createContent({
      title: '音声作品',
      files: [
        { name: '01.mp3', body: 'ONE' },
        { name: '02.mp3', body: 'TWO' }
      ],
      publisherId
    });

    const res = await request(app).get(`/api/contents/${id}/download`).responseType('blob');

    // ここがずれると転送が黙って壊れる
    expect(Number(res.headers['content-length'])).toBe((res.body as Buffer).byteLength);
  });

  it('items でファイルを絞れる', async () => {
    const id = await createContent({
      title: '音声作品',
      files: [
        { name: '01.mp3', body: 'ONE' },
        { name: '02.mp3', body: 'TWO' },
        { name: '03.mp3', body: 'THREE' }
      ],
      publisherId
    });

    const res = await request(app)
      .get(`/api/contents/${id}/download`)
      .query({ items: `${id}:0,2` })
      .responseType('blob');

    expect((await readZipEntries(res.body as Buffer)).map((e) => e.name)).toEqual([
      '[サークル名] 音声作品/01.mp3',
      '[サークル名] 音声作品/03.mp3'
    ]);
  });

  it('複数ファイル作品の1本は原本名を後ろに残した名前で返す', async () => {
    const id = await createContent({
      title: '音声作品',
      files: [
        { name: '01.mp3', body: 'ONE' },
        { name: '02.mp3', body: 'TWO' }
      ],
      publisherId
    });

    const res = await request(app)
      .get(`/api/contents/${id}/download`)
      .query({ items: `${id}:1` })
      .responseType('blob');

    expect(parseContentDispositionFilename(res.headers['content-disposition'])).toBe(
      '[サークル名] 音声作品 - 02.mp3'
    );
    expect((res.body as Buffer).toString('utf8')).toBe('TWO');
  });

  it('元の名前があれば単品の名前にもそれを使い（日本語は filename*）、中身は保存名のファイル', async () => {
    const id = await createContent({
      title: '音声作品',
      files: [
        { name: '0001.mp3', body: 'ONE', originalName: 'イントロ: 序章.mp3' },
        { name: '0002.mp3', body: 'TWO', originalName: 'verse.mp3' }
      ],
      publisherId
    });

    const res = await request(app)
      .get(`/api/contents/${id}/download`)
      .query({ items: `${id}:0` })
      .responseType('blob');

    const header = res.headers['content-disposition'] as string;
    // 危険文字（:）は均され、日本語は filename* で渡る
    expect(parseContentDispositionFilename(header)).toBe(
      '[サークル名] 音声作品 - イントロ 序章.mp3'
    );
    expect(header).toContain("filename*=UTF-8''");
    expect((res.body as Buffer).toString('utf8')).toBe('ONE');
  });

  it('zip の中も元の名前になる（同じ名前は (2)）', async () => {
    const id = await createContent({
      title: '音声作品',
      files: [
        { name: '0001.mp3', body: 'ONE', originalName: 'same.mp3' },
        { name: '0002.mp3', body: 'TWO', originalName: 'same.mp3' }
      ],
      publisherId
    });

    const res = await request(app).get(`/api/contents/${id}/download`).responseType('blob');

    const entries = await readZipEntries(res.body as Buffer);
    expect(entries.map((e) => [e.name, e.text])).toEqual([
      ['[サークル名] 音声作品/same.mp3', 'ONE'],
      ['[サークル名] 音声作品/same (2).mp3', 'TWO']
    ]);
  });

  it('バリアントを含めるとラベル配下に入る', async () => {
    const variantId = await createContent({
      title: '作品タイトル',
      label: 'PDF版',
      parentContentId: rootId,
      files: [{ name: '本編.pdf', body: 'PDF' }]
    });

    const res = await request(app)
      .get(`/api/contents/${rootId}/download`)
      .query({ items: `${rootId}:*|${variantId}:*` })
      .responseType('blob');

    expect((await readZipEntries(res.body as Buffer)).map((e) => e.name)).toEqual([
      '[サークル名] 作品タイトル/content.cbz',
      '[サークル名] 作品タイトル/PDF版/本編.pdf'
    ]);
  });

  it('HEAD は本体を返さずヘッダだけ返す', async () => {
    const res = await request(app).head(`/api/contents/${rootId}/download`);

    expect(res.status).toBe(200);
    expect(res.headers['content-length']).toBe('8');
    expect(res.headers['content-disposition']).toBeDefined();
    expect(res.body).toEqual({});
  });

  it('ゴミ箱の作品は 404 にする', async () => {
    await db.content.update({ where: { id: rootId }, data: { deletedAt: new Date() } });

    const res = await request(app).get(`/api/contents/${rootId}/download`);

    expect(res.status).toBe(404);
  });

  it('存在しない作品は 404 にする', async () => {
    const res = await request(app).get('/api/contents/9999999/download');

    expect(res.status).toBe(404);
  });

  it('root の子でない作品を items に混ぜたら 404 にする', async () => {
    const other = await createContent({
      title: '別作品',
      files: [{ name: 'x.cbz', body: 'X' }],
      publisherId
    });

    const res = await request(app)
      .get(`/api/contents/${rootId}/download`)
      .query({ items: `${other}:*` });

    expect(res.status).toBe(404);
  });

  it('視聴制限で見えないバリアントは 404 にする', async () => {
    // 単品ガードは root しか見ないので、ここを通ると制限を迂回できてしまう
    const variantId = await createContent({
      title: '作品タイトル',
      label: 'R18版',
      parentContentId: rootId,
      maturityRatingId: 'r18',
      files: [{ name: 'r18.pdf', body: 'R18' }]
    });
    auth = stubAuth({ role: 'user', allowedMaturityIds: [], allowUnrated: true });

    const res = await request(app)
      .get(`/api/contents/${rootId}/download`)
      .query({ items: `${variantId}:*` });

    expect(res.status).toBe(404);
  });

  it('items の書式が不正なら 400 にする', async () => {
    const res = await request(app).get(`/api/contents/${rootId}/download`).query({ items: 'abc' });

    expect(res.status).toBe(400);
  });

  it('上限を超えるファイル数の指定は 400 にする', async () => {
    const res = await request(app)
      .get(`/api/contents/${rootId}/download`)
      .query({ items: `${rootId}:0-5000` });

    expect(res.status).toBe(400);
  });

  it('DB にはあるが実体が無いファイルは 404 にする', async () => {
    await db.contentFile.create({
      data: { contentId: rootId, fileIndex: 1, fileName: 'missing.cbz' }
    });

    const res = await request(app).get(`/api/contents/${rootId}/download`);

    expect(res.status).toBe(404);
  });
});
