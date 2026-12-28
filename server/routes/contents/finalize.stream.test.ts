// @vitest-environment node
/**
 * finalize POST → NDJSON ストリームの順序・内容を検証するテスト。
 * 各 finalize.*.test.ts が個別シナリオを持つため、ここではストリーミング特有の
 * 挙動（イベント順序・result shape・エラー形式）に絞る。
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import { createDb } from '../../helpers/prismaClient';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { PassThrough } from 'stream';
import { ZipArchive } from 'archiver';
import { createContentsFinalizeRouter } from './finalize';
import type { FinalizeEvent } from '../../helpers/finalizeStream';
import sharp from 'sharp';

const testDbPath = path.resolve(__dirname, '../../../prisma/test13.db');
const db = createDb(`file:${testDbPath}`);

let testDataDir: string;
let app: ReturnType<typeof express>;

beforeEach(async () => {
  testDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-stream-test-'));
  app = express();
  app.use(express.json());
  app.use('/api', createContentsFinalizeRouter(db, testDataDir));

  await db.imageMeta.deleteMany();
  await db.contentFile.deleteMany();
  await db.content.deleteMany();
  await db.contentType.upsert({
    where: { id: 'files' },
    create: { id: 'files', name: 'ファイル' },
    update: {}
  });
  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: 'マンガ' },
    update: {}
  });
  await db.contentType.upsert({
    where: { id: 'image' },
    create: { id: 'image', name: '画像' },
    update: {}
  });
});

afterEach(async () => {
  await db.imageMeta.deleteMany();
  await db.contentFile.deleteMany();
  await db.content.deleteMany();
  await fs.promises.rm(testDataDir, { recursive: true, force: true });
});

function parseNdjson(text: string): FinalizeEvent[] {
  return text
    .split('\n')
    .filter(Boolean)
    .map((l) => JSON.parse(l) as FinalizeEvent);
}

function lastEvent(events: FinalizeEvent[]): FinalizeEvent {
  return events[events.length - 1];
}

async function writeStaging(
  contentId: number,
  slotIndex: number,
  files: Record<string, string | Buffer>
) {
  const dir = path.join(testDataDir, '.staging', String(contentId), `slot_${slotIndex}`);
  fs.mkdirSync(dir, { recursive: true });
  for (const [name, data] of Object.entries(files)) {
    if (typeof data === 'string') {
      fs.writeFileSync(path.join(dir, name), data);
    } else {
      fs.writeFileSync(path.join(dir, name), data);
    }
  }
}

async function solidImageBuffer(): Promise<Buffer> {
  return sharp({
    create: { width: 32, height: 32, channels: 3, background: { r: 100, g: 100, b: 100 } }
  })
    .png()
    .toBuffer();
}

/** 複数の画像 Buffer から CBZ (zip) バッファを生成する。テスト用 pre-made cbz 作成に使う。 */
function makeCbzBuffer(imageBuffers: Buffer[]): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    const pass = new PassThrough();
    pass.on('data', (c: Buffer) => chunks.push(c));
    pass.on('end', () => resolve(Buffer.concat(chunks)));
    pass.on('error', reject);
    const arc = new ZipArchive({ zlib: { level: 0 } });
    arc.on('error', reject);
    arc.pipe(pass);
    imageBuffers.forEach((buf, i) =>
      arc.append(buf, { name: `p${String(i + 1).padStart(3, '0')}.png` })
    );
    arc.finalize();
  });
}

// ---- 非画像（files）経路 ----
describe('非画像コンテンツの finalize ストリーム', () => {
  it('Content-Type が application/x-ndjson になる', async () => {
    const content = await db.content.create({ data: { title: 'test', contentTypeId: 'files' } });
    await writeStaging(content.id, 0, { 'sample.txt': 'hello' });

    const res = await request(app)
      .post(`/api/contents/${content.id}/finalize`)
      .send({ contentTypeId: 'files', slots: [{}] });

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/application\/x-ndjson/);
  });

  it('saving → finalizing → result(success:true) の順で流れる', async () => {
    const content = await db.content.create({ data: { title: 'test', contentTypeId: 'files' } });
    await writeStaging(content.id, 0, { 'sample.txt': 'hello' });

    const res = await request(app)
      .post(`/api/contents/${content.id}/finalize`)
      .send({ contentTypeId: 'files', slots: [{}] });

    const events = parseNdjson(res.text);
    const steps = events
      .filter((e) => e.type === 'progress')
      .map((e) => (e as Extract<FinalizeEvent, { type: 'progress' }>).step);
    const result = lastEvent(events);

    // saving → finalizing の順
    expect(steps.indexOf('saving')).toBeLessThan(steps.indexOf('finalizing'));
    // 最終行は result
    expect(result.type).toBe('result');
    expect((result as Extract<FinalizeEvent, { type: 'result'; success: true }>).success).toBe(
      true
    );
  });

  it('result に path と variantIds が含まれる', async () => {
    const content = await db.content.create({ data: { title: 'test', contentTypeId: 'files' } });
    await writeStaging(content.id, 0, { 'a.txt': 'a' });

    const res = await request(app)
      .post(`/api/contents/${content.id}/finalize`)
      .send({ contentTypeId: 'files', slots: [{}] });

    const events = parseNdjson(res.text);
    const result = lastEvent(events) as Extract<FinalizeEvent, { type: 'result'; success: true }>;
    expect(result.success).toBe(true);
    expect(typeof result.path).toBe('string');
    expect(Array.isArray(result.variantIds)).toBe(true);
  });

  it('バリアントスロットは result.variantIds で返る（res.body.variantIds ではない）', async () => {
    const content = await db.content.create({ data: { title: 'test', contentTypeId: 'files' } });
    await writeStaging(content.id, 1, { 'v.txt': 'variant' });

    const res = await request(app)
      .post(`/api/contents/${content.id}/finalize`)
      .send({
        contentTypeId: 'files',
        slots: [{}, { contentTypeId: 'files', label: 'v1' }]
      });

    const events = parseNdjson(res.text);
    const result = lastEvent(events) as Extract<FinalizeEvent, { type: 'result'; success: true }>;
    expect(result.success).toBe(true);
    expect(result.variantIds).toHaveLength(1);
    expect(result.variantIds[0].slotIndex).toBe(1);
    expect(typeof result.variantIds[0].id).toBe('number');
  });
});

// ---- manga（画像 CBZ）経路 ----
describe('manga コンテンツの finalize ストリーム', () => {
  it('archiving → hashing → finalizing → result の順で流れる', async () => {
    const content = await db.content.create({ data: { title: 'manga', contentTypeId: 'manga' } });
    const imgBuf = await solidImageBuffer();
    // 3枚の実画像を staging に置く
    await writeStaging(content.id, 0, {
      'p001.png': imgBuf,
      'p002.png': imgBuf,
      'p003.png': imgBuf
    });

    const res = await request(app)
      .post(`/api/contents/${content.id}/finalize`)
      .send({ contentTypeId: 'manga', slots: [{}] });

    const events = parseNdjson(res.text);
    const steps = events
      .filter((e) => e.type === 'progress')
      .map((e) => (e as Extract<FinalizeEvent, { type: 'progress' }>).step);

    expect(steps).toContain('archiving');
    expect(steps).toContain('hashing');
    expect(steps).toContain('finalizing');

    // 順序: archiving < 最初の hashing < finalizing
    expect(steps.indexOf('archiving')).toBeLessThan(steps.indexOf('hashing'));
    expect(steps.lastIndexOf('hashing')).toBeLessThan(steps.indexOf('finalizing'));

    const result = lastEvent(events);
    expect(result.type).toBe('result');
    expect((result as Extract<FinalizeEvent, { type: 'result'; success: true }>).success).toBe(
      true
    );
  });

  it('hashing イベントの done は単調増加し最終値が total になる', async () => {
    const content = await db.content.create({ data: { title: 'manga2', contentTypeId: 'manga' } });
    const imgBuf = await solidImageBuffer();
    await writeStaging(content.id, 0, {
      'p001.png': imgBuf,
      'p002.png': imgBuf,
      'p003.png': imgBuf
    });

    const res = await request(app)
      .post(`/api/contents/${content.id}/finalize`)
      .send({ contentTypeId: 'manga', slots: [{}] });

    const events = parseNdjson(res.text);
    const hashEvents = events.filter(
      (e): e is Extract<FinalizeEvent, { type: 'progress' }> =>
        e.type === 'progress' &&
        (e as Extract<FinalizeEvent, { type: 'progress' }>).step === 'hashing'
    );

    expect(hashEvents.length).toBeGreaterThan(0);
    // done は単調増加
    for (let i = 1; i < hashEvents.length; i++) {
      expect(hashEvents[i].done!).toBeGreaterThanOrEqual(hashEvents[i - 1].done!);
    }
    // 最後の hashing イベントで done === total
    const last = hashEvents[hashEvents.length - 1];
    expect(last.done).toBe(last.total);
    expect(last.total).toBe(3); // 3 枚
  });
});

// ---- hashing 進捗が出ない経路の回帰 ----
// allImages=false（pre-made cbz / image 型）でも hashing イベントが流れることを保証
describe('pre-made cbz / image 型でも hashing イベントが流れる', () => {
  it('pre-made cbz を manga として finalize すると hashing イベントが流れる', async () => {
    const content = await db.content.create({
      data: { title: 'cbz-manga', contentTypeId: 'manga' }
    });
    const imgBuf = await solidImageBuffer();
    // 3 ページの cbz を staging に置く（allImages=false 経路）
    const cbzBuf = await makeCbzBuffer([imgBuf, imgBuf, imgBuf]);
    await writeStaging(content.id, 0, { 'manga.cbz': cbzBuf });

    const res = await request(app)
      .post(`/api/contents/${content.id}/finalize`)
      .send({ contentTypeId: 'manga', slots: [{}] });

    const events = parseNdjson(res.text);
    const hashEvents = events.filter(
      (e): e is Extract<FinalizeEvent, { type: 'progress' }> =>
        e.type === 'progress' &&
        (e as Extract<FinalizeEvent, { type: 'progress' }>).step === 'hashing'
    );

    expect(hashEvents.length).toBeGreaterThan(0);
    const last = hashEvents[hashEvents.length - 1];
    expect(last.done).toBe(last.total);
    expect(last.total).toBe(3); // cbz 内 3 ページ

    const result = lastEvent(events);
    expect(result.type).toBe('result');
    expect((result as Extract<FinalizeEvent, { type: 'result'; success: true }>).success).toBe(
      true
    );
  });

  it('loose 画像を image 型として finalize すると hashing イベントが流れる', async () => {
    const content = await db.content.create({
      data: { title: 'loose-img', contentTypeId: 'image' }
    });
    const imgBuf = await solidImageBuffer();
    await writeStaging(content.id, 0, { 'p001.png': imgBuf, 'p002.png': imgBuf });

    const res = await request(app)
      .post(`/api/contents/${content.id}/finalize`)
      .send({ contentTypeId: 'image', slots: [{}] });

    const events = parseNdjson(res.text);
    const hashEvents = events.filter(
      (e): e is Extract<FinalizeEvent, { type: 'progress' }> =>
        e.type === 'progress' &&
        (e as Extract<FinalizeEvent, { type: 'progress' }>).step === 'hashing'
    );

    expect(hashEvents.length).toBeGreaterThan(0);
    const last = hashEvents[hashEvents.length - 1];
    expect(last.done).toBe(last.total);
    expect(last.total).toBe(2); // 2 枚

    const result = lastEvent(events);
    expect((result as Extract<FinalizeEvent, { type: 'result'; success: true }>).success).toBe(
      true
    );
  });
});

// ---- バリデーション失敗 ----
describe('バリデーション失敗は HTTP 400 を返す（ストリーム開始前）', () => {
  it('slots なしで 400', async () => {
    const content = await db.content.create({ data: { title: 'err', contentTypeId: 'files' } });
    const res = await request(app)
      .post(`/api/contents/${content.id}/finalize`)
      .send({ contentTypeId: 'files' }); // slots なし

    expect(res.status).toBe(400);
  });
});

// ---- PDF hashing 進捗 ----
describe('PDF finalize でも hashing イベントが流れる', () => {
  const SAMPLE_PDF = path.resolve(__dirname, '../../test/fixtures/sample.pdf');

  it('PDF を finalize すると pdf_analyzing の後に hashing イベントが流れる', async () => {
    const content = await db.content.create({
      data: { title: 'pdf-hash', contentTypeId: 'manga' }
    });
    const stagingDir = path.join(testDataDir, '.staging', String(content.id), 'slot_0');
    fs.mkdirSync(stagingDir, { recursive: true });
    fs.copyFileSync(SAMPLE_PDF, path.join(stagingDir, 'sample.pdf'));

    const res = await request(app)
      .post(`/api/contents/${content.id}/finalize`)
      .send({ contentTypeId: 'manga', slots: [{ contentTypeId: 'manga' }] });

    const events = parseNdjson(res.text);
    const steps = events
      .filter((e): e is Extract<FinalizeEvent, { type: 'progress' }> => e.type === 'progress')
      .map((e) => (e as Extract<FinalizeEvent, { type: 'progress' }>).step);
    const hashEvents = events.filter(
      (e): e is Extract<FinalizeEvent, { type: 'progress' }> =>
        e.type === 'progress' &&
        (e as Extract<FinalizeEvent, { type: 'progress' }>).step === 'hashing'
    );

    // pdf_analyzing → hashing → finalizing の順
    expect(steps).toContain('pdf_analyzing');
    expect(steps).toContain('hashing');
    expect(steps.indexOf('pdf_analyzing')).toBeLessThan(steps.indexOf('hashing'));
    expect(steps.lastIndexOf('hashing')).toBeLessThan(steps.indexOf('finalizing'));

    // 最後の hashing で done === total かつ total > 0
    expect(hashEvents.length).toBeGreaterThan(0);
    const last = hashEvents[hashEvents.length - 1];
    expect(last.done).toBe(last.total);
    expect(last.total ?? 0).toBeGreaterThan(0);

    expect(
      (lastEvent(events) as Extract<FinalizeEvent, { type: 'result'; success: true }>).success
    ).toBe(true);
  });
});

// ---- バリアント PDF 閲覧可能化 ----
describe('バリアントスロットの PDF が正しく閲覧可能になる', () => {
  const SAMPLE_PDF = path.resolve(__dirname, '../../test/fixtures/sample.pdf');

  async function setupPdfStaging(contentId: number, slotIndex: number) {
    const stagingDir = path.join(testDataDir, '.staging', String(contentId), `slot_${slotIndex}`);
    fs.mkdirSync(stagingDir, { recursive: true });
    fs.copyFileSync(SAMPLE_PDF, path.join(stagingDir, 'sample.pdf'));
  }

  it('バリアント PDF の contentFile.length が pageCount になる（閲覧可能化）', async () => {
    await db.contentType.upsert({
      where: { id: 'cg' },
      create: { id: 'cg', name: 'CG集' },
      update: {}
    });
    const content = await db.content.create({
      data: { title: 'pdf-variant', contentTypeId: 'manga' }
    });
    await setupPdfStaging(content.id, 0);
    await setupPdfStaging(content.id, 1);

    const res = await request(app)
      .post(`/api/contents/${content.id}/finalize`)
      .send({
        contentTypeId: 'manga',
        slots: [{ contentTypeId: 'manga' }, { contentTypeId: 'manga', label: '特典版' }]
      });

    expect(res.status).toBe(200);
    const events = parseNdjson(res.text);
    const result = lastEvent(events) as Extract<FinalizeEvent, { type: 'result'; success: true }>;
    expect(result.success).toBe(true);
    expect(result.variantIds).toHaveLength(1);

    const variantId = result.variantIds[0].id;

    // 修正前は null のまま → 閲覧時 0 ページ扱い → 全ページ 404
    const variantCf = await db.contentFile.findFirst({ where: { contentId: variantId } });
    expect(variantCf?.length).toBeGreaterThan(0);

    // imageMeta が生成されていること（ページサイズ算出に必要）
    const variantMetas = await db.imageMeta.findMany({ where: { contentId: variantId } });
    expect(variantMetas.length).toBe(variantCf?.length);

    // カバーが設定されていること
    const variantContent = await db.content.findUnique({ where: { id: variantId } });
    expect(variantContent?.thumbnailPath).toBeTruthy();
  }, 60_000);

  it('バリアント PDF finalize でバリアントの slotOrdinal を持つ hashing イベントが流れる', async () => {
    await db.contentType.upsert({
      where: { id: 'cg' },
      create: { id: 'cg', name: 'CG集' },
      update: {}
    });
    const content = await db.content.create({
      data: { title: 'pdf-variant-hash', contentTypeId: 'manga' }
    });
    await setupPdfStaging(content.id, 0);
    await setupPdfStaging(content.id, 1);

    const res = await request(app)
      .post(`/api/contents/${content.id}/finalize`)
      .send({
        contentTypeId: 'manga',
        slots: [{ contentTypeId: 'manga' }, { contentTypeId: 'manga', label: '特典版' }]
      });

    const events = parseNdjson(res.text);
    const hashEvents = events.filter(
      (e): e is Extract<FinalizeEvent, { type: 'progress' }> =>
        e.type === 'progress' &&
        (e as Extract<FinalizeEvent, { type: 'progress' }>).step === 'hashing'
    );

    // slotOrdinal=2 の hashing イベントが存在する（バリアント分）
    const variantHash = hashEvents.filter((e) => e.slotOrdinal === 2);
    expect(variantHash.length).toBeGreaterThan(0);
    const lastVH = variantHash[variantHash.length - 1];
    expect(lastVH.done).toBe(lastVH.total);
    expect(lastVH.total ?? 0).toBeGreaterThan(0);
  }, 60_000);
});

// ---- 複数スロット: slotOrdinal/slotCount ----
describe('複数スロット時の進捗イベントに slotOrdinal/slotCount が含まれる', () => {
  it('slotCount は content-bearing スロット数になる', async () => {
    const content = await db.content.create({ data: { title: 'multi', contentTypeId: 'files' } });
    // slot_0 と slot_1 に staging を置く（2スロット）
    await writeStaging(content.id, 0, { 'a.txt': 'a' });
    await writeStaging(content.id, 1, { 'b.txt': 'b' });

    const res = await request(app)
      .post(`/api/contents/${content.id}/finalize`)
      .send({
        contentTypeId: 'files',
        slots: [{}, { contentTypeId: 'files', label: 'v1' }]
      });

    const events = parseNdjson(res.text);
    const progressEvents = events.filter(
      (e): e is Extract<FinalizeEvent, { type: 'progress' }> => e.type === 'progress'
    );
    expect(progressEvents.length).toBeGreaterThan(0);
    // 全 progress イベントに slotOrdinal と slotCount が含まれる
    for (const e of progressEvents) {
      expect(typeof e.slotOrdinal).toBe('number');
      expect(e.slotCount).toBe(2);
    }
  });
});
