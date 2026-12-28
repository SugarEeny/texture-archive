// @vitest-environment node
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import * as fs from 'fs';
import os from 'os';
import path from 'path';
import { createDb } from '../../helpers/prismaClient';
import { FINGERPRINT_VERSION } from '../../helpers/duplicates/duplicateConstants';
import {
  isFpcalcAvailable,
  __resetFpcalcAvailabilityForTest
} from '../../helpers/fingerprint/fpcalcAvailability';
import { createFingerprintStatusRouter } from './fingerprintStatus';
import { errorHandler } from '../../middleware/errorHandler';
import { stubAuth, ensureTestUser } from '../../test/stubAuth';

// 専用 test116.db（母集団が DB 全体なので共有 test.db では他ファイルの作品が混ざる）
const testDbPath = path.resolve(__dirname, '../../../prisma/test116.db');
const db = createDb(`file:${testDbPath}`);

let dataDir: string;
let app: express.Application;

interface WorkOptions {
  contentTypeId?: string;
  path?: string | null;
  fingerprintVersion?: number | null;
  parentContentId?: number | null;
  deletedAt?: Date | null;
}

async function makeWork(title: string, options: WorkOptions = {}): Promise<number> {
  const c = await db.content.create({
    data: {
      title,
      contentTypeId: options.contentTypeId ?? 'manga',
      path: options.path === undefined ? `contents/other/${title}` : options.path,
      fingerprintVersion: options.fingerprintVersion ?? null,
      parentContentId: options.parentContentId ?? null,
      deletedAt: options.deletedAt ?? null
    }
  });
  return c.id;
}

/** fpcalc の有無を固定する（実行環境に依存させない） */
async function setFpcalc(available: boolean): Promise<void> {
  __resetFpcalcAvailabilityForTest();
  await isFpcalcAvailable(() => Promise.resolve(available));
}

beforeEach(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-backfill-route-'));
  await ensureTestUser(db);
  app = express();
  app.use(express.json());
  app.use(stubAuth());
  app.use('/api', createFingerprintStatusRouter(db));
  app.use(errorHandler);

  // fileSourceContentId は onDelete: Restrict なので、参照を外してから消す
  await db.content.updateMany({ data: { fileSourceContentId: null } });
  await db.content.deleteMany();
  for (const [id, name] of [
    ['manga', '漫画'],
    ['video', '動画'],
    ['audio', 'オーディオ'],
    ['game', 'ゲーム']
  ]) {
    await db.contentType.upsert({ where: { id }, create: { id, name }, update: {} });
  }
  await setFpcalc(true);
});

afterAll(async () => {
  fs.rmSync(dataDir, { recursive: true, force: true });
  await db.$disconnect();
});

describe('GET /api/duplicates/fingerprint-status', () => {
  it('未計算の作品を種別ごとに数える', async () => {
    await makeWork('漫画1');
    await makeWork('漫画2');
    await makeWork('動画1', { contentTypeId: 'video' });

    const res = await request(app).get('/api/duplicates/fingerprint-status');

    expect(res.status).toBe(200);
    expect(res.body.pending).toEqual({ image: 2, video: 1, audio: 0 });
    expect(res.body.pendingTotal).toBe(3);
  });

  it('計算済みは数えない', async () => {
    await makeWork('計算済み', { fingerprintVersion: FINGERPRINT_VERSION });
    await makeWork('未計算');

    const res = await request(app).get('/api/duplicates/fingerprint-status');
    expect(res.body.pendingTotal).toBe(1);
  });

  // 版を上げたら全件が対象に戻る（UI から force を出さなくて済む理由）
  it('版が古い作品は未計算として数える', async () => {
    await makeWork('旧版', { fingerprintVersion: FINGERPRINT_VERSION - 1 });
    const res = await request(app).get('/api/duplicates/fingerprint-status');
    expect(res.body.pending.image).toBe(1);
  });

  // 外さないとアップロード未完了の作品が永久に残り、押しても減らないバッジになる
  it('finalize 前（path なし）の作品は数えない', async () => {
    await makeWork('未完了', { path: null });
    const res = await request(app).get('/api/duplicates/fingerprint-status');
    expect(res.body.pendingTotal).toBe(0);
  });

  it('指紋を取れない種別は数えない', async () => {
    await makeWork('ゲーム', { contentTypeId: 'game' });
    const res = await request(app).get('/api/duplicates/fingerprint-status');
    expect(res.body.pendingTotal).toBe(0);
  });

  // finalize も親にしか指紋を作らないので、子を数えると永久に減らない
  it('バリアントの子は数えない', async () => {
    const parent = await makeWork('親', { fingerprintVersion: FINGERPRINT_VERSION });
    await makeWork('子', { parentContentId: parent });

    const res = await request(app).get('/api/duplicates/fingerprint-status');
    expect(res.body.pendingTotal).toBe(0);
  });

  it('ゴミ箱の作品は数えない', async () => {
    await makeWork('捨てた', { deletedAt: new Date() });
    const res = await request(app).get('/api/duplicates/fingerprint-status');
    expect(res.body.pendingTotal).toBe(0);
  });

  it('実体を借りている作品は数えない', async () => {
    const lender = await makeWork('貸し元', { fingerprintVersion: FINGERPRINT_VERSION });
    const borrower = await makeWork('借り手');
    await db.content.update({
      where: { id: borrower },
      data: { fileSourceContentId: lender }
    });

    const res = await request(app).get('/api/duplicates/fingerprint-status');
    expect(res.body.pendingTotal).toBe(0);
  });

  it('fpcalc の可用性を返す', async () => {
    await setFpcalc(false);
    const res = await request(app).get('/api/duplicates/fingerprint-status');
    expect(res.body.fpcalcAvailable).toBe(false);
  });
});
