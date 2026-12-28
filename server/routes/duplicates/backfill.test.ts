// @vitest-environment node
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import * as fs from 'fs';
import os from 'os';
import path from 'path';
import { createDb } from '../../helpers/prismaClient';
import { BackgroundTaskRegistry } from '../../helpers/backgroundTasks/taskRegistry';
import { FINGERPRINT_BACKFILL_TASK_ID } from '../../helpers/duplicates/runFingerprintBackfill';
import { FINGERPRINT_VERSION } from '../../helpers/duplicates/duplicateConstants';
import {
  isFpcalcAvailable,
  __resetFpcalcAvailabilityForTest
} from '../../helpers/fingerprint/fpcalcAvailability';
import { createDuplicateBackfillRouter } from './backfill';
import { errorHandler } from '../../middleware/errorHandler';
import { stubAuth, ensureTestUser } from '../../test/stubAuth';

// 専用 test117.db（fingerprintStatus.test.ts と同型で互いに deleteMany するので DB を分ける）
const testDbPath = path.resolve(__dirname, '../../../prisma/test117.db');
const db = createDb(`file:${testDbPath}`);

let dataDir: string;
let app: express.Application;
let registry: BackgroundTaskRegistry;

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

/** タスクが終わるまで待つ。走査は 202 のあと裏で走る */
async function waitForTask(): Promise<void> {
  for (let i = 0; i < 200; i++) {
    if (registry.get(FINGERPRINT_BACKFILL_TASK_ID)?.status !== 'running') return;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error('タスクが終わりませんでした');
}

/** fpcalc の有無を固定する（実行環境に依存させない） */
async function setFpcalc(available: boolean): Promise<void> {
  __resetFpcalcAvailabilityForTest();
  await isFpcalcAvailable(() => Promise.resolve(available));
}

beforeEach(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-backfill-route-'));
  await ensureTestUser(db);
  registry = new BackgroundTaskRegistry();
  app = express();
  app.use(express.json());
  app.use(stubAuth());
  app.use('/api', createDuplicateBackfillRouter(db, dataDir, registry));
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

describe('POST /api/duplicates/backfill', () => {
  it('202 を返してタスクが走り、指紋が計算済みになる', async () => {
    const id = await makeWork('漫画1');

    const res = await request(app)
      .post('/api/duplicates/backfill')
      .send({ kinds: ['image'] });
    expect(res.status).toBe(202);
    expect(res.body.task).toMatchObject({ id: FINGERPRINT_BACKFILL_TASK_ID, status: 'running' });

    await waitForTask();
    const after = await db.content.findUnique({
      where: { id },
      select: { fingerprintVersion: true }
    });
    expect(after?.fingerprintVersion).toBe(FINGERPRINT_VERSION);
  });

  it('選んだ種別だけを対象にする', async () => {
    const manga = await makeWork('漫画1');
    const video = await makeWork('動画1', { contentTypeId: 'video' });

    await request(app)
      .post('/api/duplicates/backfill')
      .send({ kinds: ['image'] });
    await waitForTask();

    const rows = await db.content.findMany({
      where: { id: { in: [manga, video] } },
      select: { id: true, fingerprintVersion: true }
    });
    expect(rows.find((r) => r.id === manga)?.fingerprintVersion).toBe(FINGERPRINT_VERSION);
    expect(rows.find((r) => r.id === video)?.fingerprintVersion).toBeNull();
  });

  // 「先に大量の作品を積んで 2 回投げる」は実処理の速さ次第で先に終わってしまう。
  // 終わらないタスクを同じ種類キーで立てて、時間ではなく振る舞いを見る
  it('同じ走査が走っている間は二重に開始できない', async () => {
    await makeWork('漫画1');
    registry.start(
      { id: FINGERPRINT_BACKFILL_TASK_ID, label: 'ハッシュ計算' },
      () => new Promise<string>(() => {})
    );

    const res = await request(app)
      .post('/api/duplicates/backfill')
      .send({ kinds: ['image'] });
    expect(res.status).toBe(409);
  });

  it('対象が無くてもタスクとして完了する', async () => {
    const res = await request(app)
      .post('/api/duplicates/backfill')
      .send({ kinds: ['image'] });
    expect(res.status).toBe(202);

    await waitForTask();
    const task = registry.get(FINGERPRINT_BACKFILL_TASK_ID);
    expect(task?.status).toBe('succeeded');
    expect(task?.summary).toBe('計算する作品がありませんでした');
  });

  // 黙って進めると「12 件計算しました」と出るのに 1 件も保存されない
  it('fpcalc が無いのに音声を選んだら 400 で理由を返す', async () => {
    await setFpcalc(false);
    const res = await request(app)
      .post('/api/duplicates/backfill')
      .send({ kinds: ['audio'] });

    expect(res.status).toBe(400);
    expect(res.body.error).toContain('fpcalc');
    expect(registry.get(FINGERPRINT_BACKFILL_TASK_ID)).toBeNull();
  });

  it('種別を指定しないと 400（既定で全部にしない）', async () => {
    expect((await request(app).post('/api/duplicates/backfill').send({})).status).toBe(400);
    expect((await request(app).post('/api/duplicates/backfill').send({ kinds: [] })).status).toBe(
      400
    );
  });

  it('知らない種別や余分なキーは 400', async () => {
    expect(
      (
        await request(app)
          .post('/api/duplicates/backfill')
          .send({ kinds: ['hologram'] })
      ).status
    ).toBe(400);
    expect(
      (
        await request(app)
          .post('/api/duplicates/backfill')
          .send({ kinds: ['image'], force: true })
      ).status
    ).toBe(400);
  });
});
