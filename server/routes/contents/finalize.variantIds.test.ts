// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import { createDb } from '../../helpers/prismaClient';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { createContentsFinalizeRouter } from './finalize';
import type { FinalizeEvent } from '../../helpers/finalizeStream';

function parseNdjsonResult(
  text: string
): Extract<FinalizeEvent, { type: 'result'; success: true }> {
  const lines = text.split('\n').filter(Boolean);
  return JSON.parse(lines[lines.length - 1]) as Extract<
    FinalizeEvent,
    { type: 'result'; success: true }
  >;
}

const testDbPath = path.resolve(__dirname, '../../../prisma/test7.db');
const db = createDb(`file:${testDbPath}`);

let testDataDir: string;
let app: ReturnType<typeof express>;

beforeEach(async () => {
  testDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-finalize-vid-'));
  app = express();
  app.use(express.json());
  app.use('/api', createContentsFinalizeRouter(db, testDataDir));

  await db.contentFile.deleteMany();
  await db.content.deleteMany();
  for (const [id, name] of [['files', 'その他ファイル']] as const) {
    await db.contentType.upsert({ where: { id }, create: { id, name }, update: {} });
  }
});

afterEach(async () => {
  await db.contentFile.deleteMany();
  await db.content.deleteMany();
  await fs.promises.rm(testDataDir, { recursive: true, force: true });
});

describe('POST /api/contents/:id/finalize — variantIds', () => {
  it('バリアントスロットの子 Content ID を variantIds で返す', async () => {
    const parent = await db.content.create({
      data: { title: 'テスト作品', contentTypeId: 'files' }
    });

    const stagingDir = path.join(testDataDir, '.staging', String(parent.id), 'slot_1');
    fs.mkdirSync(stagingDir, { recursive: true });
    fs.writeFileSync(path.join(stagingDir, 'sample.txt'), 'hello');

    const res = await request(app)
      .post(`/api/contents/${parent.id}/finalize`)
      .send({
        contentTypeId: 'files',
        slots: [{}, { contentTypeId: 'files', label: 'バリアント1' }]
      });

    expect(res.status).toBe(200);
    const result = parseNdjsonResult(res.text);
    expect(result.success).toBe(true);
    expect(result.variantIds).toHaveLength(1);
    expect(result.variantIds[0].slotIndex).toBe(1);
    expect(typeof result.variantIds[0].id).toBe('number');

    const child = await db.content.findUnique({ where: { id: result.variantIds[0].id } });
    expect(child?.parentContentId).toBe(parent.id);
    expect(child?.label).toBe('バリアント1');
  });

  // label にリテラルを入れると表示側の自動採番（main / variantN）が効かず、
  // 名前を付けずに作ったバリアントが全部同じ 'variant' になって見分けられない
  it('label 未指定のバリアントは label を null で保存する', async () => {
    const parent = await db.content.create({
      data: { title: '無名バリアントの作品', contentTypeId: 'files' }
    });

    const stagingDir = path.join(testDataDir, '.staging', String(parent.id), 'slot_1');
    fs.mkdirSync(stagingDir, { recursive: true });
    fs.writeFileSync(path.join(stagingDir, 'sample.txt'), 'hello');

    const res = await request(app)
      .post(`/api/contents/${parent.id}/finalize`)
      .send({ contentTypeId: 'files', slots: [{}, { contentTypeId: 'files' }] });

    expect(res.status).toBe(200);
    const result = parseNdjsonResult(res.text);
    expect(result.variantIds).toHaveLength(1);

    const child = await db.content.findUnique({ where: { id: result.variantIds[0].id } });
    expect(child?.label).toBeNull();
  });

  it('スロットにファイルがない場合 variantIds は空配列', async () => {
    const parent = await db.content.create({
      data: { title: 'テスト作品2', contentTypeId: 'files' }
    });

    const res = await request(app)
      .post(`/api/contents/${parent.id}/finalize`)
      .send({
        contentTypeId: 'files',
        slots: [{}, { contentTypeId: 'files', label: 'ファイルなし' }]
      });

    expect(res.status).toBe(200);
    expect(parseNdjsonResult(res.text).variantIds).toHaveLength(0);
  });

  it('複数バリアントの場合 variantIds に全スロットの id が含まれる', async () => {
    const parent = await db.content.create({
      data: { title: 'テスト作品3', contentTypeId: 'files' }
    });

    for (const slotIdx of [1, 2]) {
      const stagingDir = path.join(testDataDir, '.staging', String(parent.id), `slot_${slotIdx}`);
      fs.mkdirSync(stagingDir, { recursive: true });
      fs.writeFileSync(path.join(stagingDir, 'sample.txt'), `slot${slotIdx}`);
    }

    const res = await request(app)
      .post(`/api/contents/${parent.id}/finalize`)
      .send({
        contentTypeId: 'files',
        slots: [
          {},
          { contentTypeId: 'files', label: 'v1' },
          { contentTypeId: 'files', label: 'v2' }
        ]
      });

    expect(res.status).toBe(200);
    const result = parseNdjsonResult(res.text);
    expect(result.variantIds).toHaveLength(2);
    expect(result.variantIds.map((v) => v.slotIndex)).toEqual([1, 2]);
    expect(result.variantIds.every((v) => typeof v.id === 'number')).toBe(true);
  });

  it('編集ページで増分追加したバリアントが異なるコンテンツ ID のディレクトリを持つ', async () => {
    const parent = await db.content.create({
      data: { title: 'テスト作品4', contentTypeId: 'files' }
    });

    // 1回目: main なし + v1 追加
    const stagingDir1 = path.join(testDataDir, '.staging', String(parent.id), 'slot_1');
    fs.mkdirSync(stagingDir1, { recursive: true });
    fs.writeFileSync(path.join(stagingDir1, 'v1.txt'), 'v1');

    const res1 = await request(app)
      .post(`/api/contents/${parent.id}/finalize`)
      .send({ contentTypeId: 'files', slots: [{}, { contentTypeId: 'files', label: 'v1' }] });

    expect(res1.status).toBe(200);
    const result1 = parseNdjsonResult(res1.text);
    expect(result1.variantIds).toHaveLength(1);
    const v1Id = result1.variantIds[0].id;

    // 2回目: main なし + v2 追加（編集ページから再度 slot_1 として届く）
    const stagingDir2 = path.join(testDataDir, '.staging', String(parent.id), 'slot_1');
    fs.mkdirSync(stagingDir2, { recursive: true });
    fs.writeFileSync(path.join(stagingDir2, 'v2.txt'), 'v2');

    const res2 = await request(app)
      .post(`/api/contents/${parent.id}/finalize`)
      .send({ contentTypeId: 'files', slots: [{}, { contentTypeId: 'files', label: 'v2' }] });

    expect(res2.status).toBe(200);
    const result2 = parseNdjsonResult(res2.text);
    expect(result2.variantIds).toHaveLength(1);
    const v2Id = result2.variantIds[0].id;

    const v1 = await db.content.findUnique({ where: { id: v1Id } });
    const v2 = await db.content.findUnique({ where: { id: v2Id } });

    // 両バリアントは自身のコンテンツ ID をリーフに持つ自己完結ディレクトリを持つ
    const v1Dir = path.basename(v1!.path!);
    const v2Dir = path.basename(v2!.path!);
    expect(v1Dir).toBe(String(v1Id));
    expect(v2Dir).toBe(String(v2Id));
    expect(v1Dir).not.toBe(v2Dir);
  });

  it('増分追加バリアントの contentFiles に前バリアントのファイルが混入しない', async () => {
    await db.contentType.upsert({
      where: { id: 'image' },
      create: { id: 'image', name: '画像' },
      update: {}
    });
    const parent = await db.content.create({
      data: { title: 'テスト作品5', contentTypeId: 'image' }
    });

    // 1回目: v1 に画像 2 枚
    const staging1 = path.join(testDataDir, '.staging', String(parent.id), 'slot_1');
    fs.mkdirSync(staging1, { recursive: true });
    fs.writeFileSync(path.join(staging1, 'a.png'), Buffer.alloc(4, 0x89)); // ダミー
    fs.writeFileSync(path.join(staging1, 'b.png'), Buffer.alloc(4, 0x89));

    const res1 = await request(app)
      .post(`/api/contents/${parent.id}/finalize`)
      .send({ contentTypeId: 'image', slots: [{}, { contentTypeId: 'image', label: 'v1' }] });
    expect(parseNdjsonResult(res1.text).success).toBe(true);
    const v1Id = parseNdjsonResult(res1.text).variantIds[0].id;

    // 2回目: v2 に画像 3 枚
    const staging2 = path.join(testDataDir, '.staging', String(parent.id), 'slot_1');
    fs.mkdirSync(staging2, { recursive: true });
    fs.writeFileSync(path.join(staging2, 'x.png'), Buffer.alloc(4, 0x89));
    fs.writeFileSync(path.join(staging2, 'y.png'), Buffer.alloc(4, 0x89));
    fs.writeFileSync(path.join(staging2, 'z.png'), Buffer.alloc(4, 0x89));

    const res2 = await request(app)
      .post(`/api/contents/${parent.id}/finalize`)
      .send({ contentTypeId: 'image', slots: [{}, { contentTypeId: 'image', label: 'v2' }] });
    expect(parseNdjsonResult(res2.text).success).toBe(true);
    const v2Id = parseNdjsonResult(res2.text).variantIds[0].id;

    // v1 の contentFiles は 2 件のまま（v2 のファイルが混入しない）
    const v1Files = await db.contentFile.findMany({ where: { contentId: v1Id } });
    expect(v1Files).toHaveLength(2);

    // v2 の contentFiles はちょうど 3 件（v1 由来の余剰ファイルが混ざらない）
    const v2Files = await db.contentFile.findMany({ where: { contentId: v2Id } });
    expect(v2Files).toHaveLength(3);
  });
});
