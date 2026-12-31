// @vitest-environment node
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import request from 'supertest';
import express from 'express';
import * as fs from 'fs';
import os from 'os';
import path from 'path';
import { createDb } from '../../helpers/prismaClient';
import { BackgroundTaskRegistry } from '../../helpers/backgroundTasks/taskRegistry';
import { DIFF_GROUP_VERSION } from '../../helpers/diffGroups/diffGroupConstants';
import { DIFF_GROUP_SCAN_TASK_ID } from '../../helpers/diffGroups/runDiffGroupScan';
import { createDiffGroupsRouter } from '../diffGroups';
import { errorHandler } from '../../middleware/errorHandler';
import { stubAuth, ensureTestUser } from '../../test/stubAuth';

// content を無条件 deleteMany するため専用 numbered DB（test168）
const testDbPath = path.resolve(__dirname, '../../../prisma/test168.db');
const db = createDb(`file:${testDbPath}`);

let dataDir: string;
let app: express.Application;
let registry: BackgroundTaskRegistry;

interface RootOptions {
  path?: string | null;
  diffGroupVersion?: number | null;
  diffGroupedAt?: Date | null;
  diffGroupsEditedAt?: Date | null;
}

/** 母集団に入る CG集 本体を作る（既定: 未計算・path あり） */
async function makeRoot(title: string, options: RootOptions = {}): Promise<number> {
  const c = await db.content.create({
    data: {
      title,
      contentTypeId: 'cg',
      path: options.path === undefined ? `contents/other/${title}` : options.path,
      diffGroupVersion: options.diffGroupVersion ?? null,
      diffGroupedAt: options.diffGroupedAt ?? null,
      diffGroupsEditedAt: options.diffGroupsEditedAt ?? null
    }
  });
  return c.id;
}

function buildApp(role: 'admin' | 'user' = 'admin'): express.Application {
  const testApp = express();
  testApp.use(express.json());
  testApp.use(stubAuth({ role }));
  testApp.use('/api', createDiffGroupsRouter(db, dataDir, registry));
  testApp.use(errorHandler);
  return testApp;
}

/** タスクが終わるまで待つ。走査は 202 のあと裏で走る */
async function waitForTask(): Promise<void> {
  for (let i = 0; i < 200; i++) {
    if (registry.get(DIFF_GROUP_SCAN_TASK_ID)?.status !== 'running') return;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error('タスクが終わりませんでした');
}

beforeEach(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-diff-group-scan-route-'));
  await ensureTestUser(db);
  registry = new BackgroundTaskRegistry();
  app = buildApp('admin');

  // fileSourceContentId は onDelete: Restrict なので、参照を外してから消す
  await db.content.updateMany({ data: { fileSourceContentId: null } });
  await db.content.deleteMany();
  await db.contentType.upsert({
    where: { id: 'cg' },
    create: { id: 'cg', name: 'CG集' },
    update: {}
  });
});

afterAll(async () => {
  fs.rmSync(dataDir, { recursive: true, force: true });
  await db.$disconnect();
});

describe('GET /api/diff-groups/status', () => {
  it('未計算 1 件 + 手動修正済み 1 件を数える', async () => {
    await makeRoot('pending');
    // 手動修正済みでも版が古ければ「走査が要る」候補として出る（走査 UI が対象数を見せるため）
    await makeRoot('edited', {
      diffGroupVersion: DIFF_GROUP_VERSION - 1,
      diffGroupsEditedAt: new Date()
    });

    const res = await request(app).get('/api/diff-groups/status');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ pending: 1, edited: 1, total: 2 });
  });

  it('対象が無ければ全部 0', async () => {
    const res = await request(app).get('/api/diff-groups/status');
    expect(res.body).toEqual({ pending: 0, edited: 0, total: 0 });
  });
});

describe('POST /api/diff-groups/backfill', () => {
  it('202 を返してタスクが走り、本体の diffGroupVersion が立つ（ImageMeta 無し）', async () => {
    const id = await makeRoot('root-only');

    const res = await request(app).post('/api/diff-groups/backfill').send({});
    expect(res.status).toBe(202);
    expect(res.body.task).toMatchObject({ id: DIFF_GROUP_SCAN_TASK_ID, status: 'running' });
    expect(res.body.targets).toBe(1);

    await waitForTask();
    const after = await db.content.findUnique({
      where: { id },
      select: { diffGroupVersion: true, diffGroupedAt: true }
    });
    expect(after?.diffGroupVersion).toBe(DIFF_GROUP_VERSION);
    expect(after?.diffGroupedAt).not.toBeNull();

    const task = registry.get(DIFF_GROUP_SCAN_TASK_ID);
    expect(task?.status).toBe('succeeded');
  });

  it('対象が無ければ 200 で task: null（タスクを立てない）', async () => {
    const res = await request(app).post('/api/diff-groups/backfill').send({});
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ task: null, targets: 0 });
  });

  it('includeEdited: false なら手動修正済みを外し、true なら含める', async () => {
    await makeRoot('edited', {
      diffGroupVersion: DIFF_GROUP_VERSION - 1,
      diffGroupsEditedAt: new Date()
    });

    const excluded = await request(app).post('/api/diff-groups/backfill').send({});
    expect(excluded.status).toBe(200);
    expect(excluded.body).toEqual({ task: null, targets: 0 });

    const included = await request(app)
      .post('/api/diff-groups/backfill')
      .send({ includeEdited: true });
    expect(included.status).toBe(202);
    expect(included.body.targets).toBe(1);
    await waitForTask();
  });

  it('limit で対象を絞る', async () => {
    await makeRoot('a');
    await makeRoot('b');

    const res = await request(app).post('/api/diff-groups/backfill').send({ limit: 1 });
    expect(res.status).toBe(202);
    expect(res.body.targets).toBe(1);
    await waitForTask();
  });

  // 「先に大量の家族を積んで 2 回投げる」は実処理の速さ次第で先に終わってしまう。
  // 終わらないタスクを同じ種類キーで立てて、時間ではなく振る舞いを見る
  it('同じ走査が走っている間は二重に開始できない', async () => {
    await makeRoot('root-only');
    registry.start(
      { id: DIFF_GROUP_SCAN_TASK_ID, label: '差分グループのスキャン' },
      () => new Promise<string>(() => {})
    );

    const res = await request(app).post('/api/diff-groups/backfill').send({});
    expect(res.status).toBe(409);
  });

  it('余計なキーは 400', async () => {
    const res = await request(app)
      .post('/api/diff-groups/backfill')
      .send({ includeEdited: true, force: true });
    expect(res.status).toBe(400);
  });

  it('limit が 0 以下は 400', async () => {
    const res = await request(app).post('/api/diff-groups/backfill').send({ limit: 0 });
    expect(res.status).toBe(400);
  });
});

describe('権限', () => {
  it('admin 以外は 403', async () => {
    const res = await request(buildApp('user')).get('/api/diff-groups/status');
    expect(res.status).toBe(403);
  });

  it('未認証は 401', async () => {
    const testApp = express();
    testApp.use(express.json());
    testApp.use('/api', createDiffGroupsRouter(db, dataDir, registry));
    testApp.use(errorHandler);

    const res = await request(testApp).get('/api/diff-groups/status');
    expect(res.status).toBe(401);
  });
});
