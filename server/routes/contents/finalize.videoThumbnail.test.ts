// @vitest-environment node
/**
 * 動画 finalize: サムネ未設定ならフレームから作る受け皿の配線テスト
 * （作品追加画面の自動サムネはブラウザが読めない動画では付かないため）
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import express from 'express';
import { execFileSync } from 'child_process';
import ffmpegPath from 'ffmpeg-static';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { createTestDb } from '../../test/createTestApp';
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

// content を deleteMany するので専用 DB
const db = createTestDb('test158.db');

let fixtureDir: string;
let sampleMkv: string;
let testDataDir: string;
let app: ReturnType<typeof express>;

beforeAll(() => {
  fixtureDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-finalize-video-thumb-fixture-'));
  sampleMkv = path.join(fixtureDir, 'episode.mkv');
  execFileSync(
    ffmpegPath as string,
    [
      '-f',
      'lavfi',
      '-i',
      'testsrc=duration=1:size=320x240:rate=30',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-an',
      '-y',
      sampleMkv
    ],
    { stdio: 'ignore' }
  );
});

afterAll(() => {
  fs.rmSync(fixtureDir, { recursive: true, force: true });
});

beforeEach(async () => {
  testDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-finalize-video-thumb-'));
  app = express();
  app.use(express.json());
  app.use('/api', createContentsFinalizeRouter(db, testDataDir));

  await db.contentFingerprint.deleteMany();
  await db.contentFile.deleteMany();
  await db.content.deleteMany();
  for (const [id, name] of [
    ['video', '動画'],
    ['files', 'その他ファイル']
  ] as const) {
    await db.contentType.upsert({ where: { id }, create: { id, name }, update: {} });
  }
});

afterEach(async () => {
  await db.contentFingerprint.deleteMany();
  await db.contentFile.deleteMany();
  await db.content.deleteMany();
  await fs.promises.rm(testDataDir, { recursive: true, force: true });
});

function stageMkv(contentId: number, slotIndex: number): void {
  const stagingDir = path.join(testDataDir, '.staging', String(contentId), `slot_${slotIndex}`);
  fs.mkdirSync(stagingDir, { recursive: true });
  fs.copyFileSync(sampleMkv, path.join(stagingDir, 'episode.mkv'));
}

function expectWebpAt(relPath: string | null | undefined): void {
  expect(relPath).toMatch(/\/\.meta\/thumbnail\.webp$/);
  const buf = fs.readFileSync(path.join(testDataDir, relPath as string));
  expect(buf.subarray(8, 12).toString()).toBe('WEBP');
}

describe('POST /api/contents/:id/finalize — 動画のサムネ', () => {
  it('サムネ未設定の mkv 作品はフレームからサムネが作られる', async () => {
    const content = await db.content.create({ data: { title: '動画', contentTypeId: 'video' } });
    stageMkv(content.id, 0);

    const res = await request(app)
      .post(`/api/contents/${content.id}/finalize`)
      .send({ contentTypeId: 'video', slots: [{ contentTypeId: 'video' }] });

    expect(res.status).toBe(200);
    expect(parseNdjsonResult(res.text).success).toBe(true);
    const updated = await db.content.findUniqueOrThrow({ where: { id: content.id } });
    expectWebpAt(updated.thumbnailPath);
  });

  it('サムネ設定済みなら finalize 後もそのまま（ユーザーが選んだサムネを上書きしない）', async () => {
    const preset = 'contents/99/.meta/thumbnail.jpg';
    const content = await db.content.create({
      data: { title: '動画', contentTypeId: 'video', thumbnailPath: preset }
    });
    stageMkv(content.id, 0);

    const res = await request(app)
      .post(`/api/contents/${content.id}/finalize`)
      .send({ contentTypeId: 'video', slots: [{ contentTypeId: 'video' }] });

    expect(res.status).toBe(200);
    const updated = await db.content.findUniqueOrThrow({ where: { id: content.id } });
    expect(updated.thumbnailPath).toBe(preset);
  });

  it('動画のバリアントにもサムネが作られる', async () => {
    // バリアントのサムネはクライアントが finalize の後に送るので、選ばれていればそちらで上書きされる
    const parent = await db.content.create({ data: { title: '動画', contentTypeId: 'video' } });
    stageMkv(parent.id, 1);

    const res = await request(app)
      .post(`/api/contents/${parent.id}/finalize`)
      .send({ contentTypeId: 'video', slots: [{}, { contentTypeId: 'video' }] });

    expect(res.status).toBe(200);
    const [{ id: childId }] = parseNdjsonResult(res.text).variantIds;
    const child = await db.content.findUniqueOrThrow({ where: { id: childId } });
    expectWebpAt(child.thumbnailPath);
  });

  it('動画以外の種別に置いた mkv ではサムネを作らない', async () => {
    const content = await db.content.create({
      data: { title: 'ファイル', contentTypeId: 'files' }
    });
    stageMkv(content.id, 0);

    const res = await request(app)
      .post(`/api/contents/${content.id}/finalize`)
      .send({ contentTypeId: 'files', slots: [{ contentTypeId: 'files' }] });

    expect(res.status).toBe(200);
    const updated = await db.content.findUniqueOrThrow({ where: { id: content.id } });
    expect(updated.thumbnailPath).toBeNull();
  });
});
