// @vitest-environment node
/**
 * 採録の一括反映の HTTP の口（`POST /inbox/apply/plan` と `POST /inbox/apply`）の結合テスト。
 *
 * 計画は何も書かないこと・ページングの丸め・適用がバックグラウンドタスクとして走ること・
 * 上書きモードのバックアップ必須ガード・二重起動の 409 を固定する。1 行ぶんの書き込み内容
 * （paid の上書き/取り込み印/サムネイル等）は `helpers/inbox/applyRow.test.ts` の責務。
 *
 * platform / content / collectedMetadata を deleteMany するため専用 numbered DB（test143）を使う。
 */
import { describe, it, expect, beforeEach, afterAll, vi } from 'vitest';
import request from 'supertest';
import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { serverEvents } from '../helpers/serverEvents/serverEventHub';
import { createTestDb } from '../test/createTestApp';
import { createInboxRouter } from './inbox';
import { stubAuth } from '../test/stubAuth';
import { errorHandler } from '../middleware/errorHandler';
import { BackgroundTaskRegistry } from '../helpers/backgroundTasks/taskRegistry';
import {
  APPLY_STEP_COSTS,
  APPLY_TASK_ID,
  APPLY_TASK_LABEL,
  runApplyTask
} from '../helpers/inbox/runApply';
import { ALL_FIELDS } from '../helpers/inbox/applyPlanTypes';
import { resolveLimit, PLAN_PAGE_LIMITS } from './inbox/apply';

const db = createTestDb('test143.db');
let dataDir: string;
let registry: BackgroundTaskRegistry;
let app: express.Express;

const DEFAULT_OPTIONS = { fields: ALL_FIELDS, overwrite: false };

function buildApp(): express.Express {
  const server = express();
  server.use(express.json());
  server.use(stubAuth({ role: 'admin' }));
  server.use('/api', createInboxRouter(db, dataDir, registry));
  server.use(errorHandler);
  return server;
}

let platformId: number;

async function seedMatching(
  externalId: string,
  collectedTitle: string,
  contentData: Record<string, unknown> = {}
): Promise<void> {
  await db.content.create({
    data: {
      title: '',
      contentTypeId: 'manga',
      platformId,
      externalId,
      ...contentData
    }
  });
  await db.collectedMetadata.create({
    data: {
      platformId,
      externalId,
      url: `https://example.test/${externalId}`,
      payload: JSON.stringify({ creators: [], tagNames: [], title: collectedTitle }),
      missing: '[]',
      moduleVersion: 1,
      collectedAt: new Date('2026-01-01T00:00:00.000Z')
    }
  });
}

/** 材料の突き合わせだけを見るページングテスト用に、まとめて安く作る（払込情報無しの空 payload） */
async function seedManyMatching(count: number): Promise<void> {
  await db.content.createMany({
    data: Array.from({ length: count }, (_, i) => ({
      title: `作品${i}`,
      contentTypeId: 'manga',
      platformId,
      externalId: `BULK-${i}`
    }))
  });
  await db.collectedMetadata.createMany({
    data: Array.from({ length: count }, (_, i) => ({
      platformId,
      externalId: `BULK-${i}`,
      url: `https://example.test/bulk-${i}`,
      payload: JSON.stringify({ creators: [], tagNames: [] }),
      missing: '[]',
      moduleVersion: 1,
      collectedAt: new Date('2026-01-01T00:00:00.000Z')
    }))
  });
}

/**
 * 内訳・直近の記録のテスト専用に、適用される行とスキップされる行を1つずつ用意する。
 * RJ01 はシリーズが空いているので適用され、RJ02 は題名・URL とも既に埋まっているため
 * 何も入らずスキップされる（`server/helpers/inbox/applyPlan.test.ts` と同じ組み立て）。
 */
async function seedApplyAndSkipRows(): Promise<void> {
  await db.content.create({
    data: {
      title: '既存の作品',
      // 採録側の url と揃えておく（違うと 'url' の変更点まで一緒に立ってしまう）
      url: 'https://example.test/RJ01',
      contentTypeId: 'manga',
      platformId,
      externalId: 'RJ01'
    }
  });
  await db.collectedMetadata.create({
    data: {
      platformId,
      externalId: 'RJ01',
      url: 'https://example.test/RJ01',
      payload: JSON.stringify({ creators: [], tagNames: [], seriesName: 'シリーズX' }),
      missing: '[]',
      moduleVersion: 1,
      collectedAt: new Date('2026-01-01T00:00:00.000Z')
    }
  });

  await db.content.create({
    data: {
      title: '人が付けた題名',
      url: 'https://example.test/RJ02',
      contentTypeId: 'manga',
      platformId,
      externalId: 'RJ02'
    }
  });
  await db.collectedMetadata.create({
    data: {
      platformId,
      externalId: 'RJ02',
      url: 'https://example.test/RJ02',
      payload: JSON.stringify({ creators: [], tagNames: [], title: '採録の題名2' }),
      missing: '[]',
      moduleVersion: 1,
      collectedAt: new Date('2026-01-01T00:00:01.000Z')
    }
  });
}

/** タスクが終わるまで待つ（202 のあと裏で走る） */
async function waitForTask(): Promise<void> {
  for (let i = 0; i < 200; i++) {
    if (registry.get(APPLY_TASK_ID)?.status !== 'running') return;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error('タスクが終わりませんでした');
}

beforeEach(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-inbox-apply-'));
  registry = new BackgroundTaskRegistry();
  app = buildApp();

  await db.collectedMetadata.deleteMany();
  await db.priceRecord.deleteMany();
  await db.content.deleteMany();
  await db.platform.deleteMany();
  await db.contentType.upsert({
    where: { id: 'manga' },
    create: { id: 'manga', name: '漫画' },
    update: {}
  });
  const platform = await db.platform.create({ data: { name: 'テストプラットフォーム' } });
  platformId = platform.id;
});

afterAll(async () => {
  fs.rmSync(dataDir, { recursive: true, force: true });
  await db.$disconnect();
});

describe('POST /api/inbox/apply/plan', () => {
  it('計画は何も書かない', async () => {
    await seedMatching('RJ01', '採録の題名');

    const res = await request(app)
      .post('/api/inbox/apply/plan')
      .send({ filter: {}, options: DEFAULT_OPTIONS });

    expect(res.status).toBe(200);
    expect(res.body.rows[0].changes.map((c: { key: string }) => c.key)).toContain('title');
    const after = await db.content.findFirst({ where: { platformId, externalId: 'RJ01' } });
    expect(after?.title).toBe('');
  });

  it('応答に write（書き込み指示）を含めない。画面は changes/notes/skipped だけ見る', async () => {
    await seedMatching('RJ01', '採録の題名');

    const res = await request(app)
      .post('/api/inbox/apply/plan')
      .send({ filter: {}, options: DEFAULT_OPTIONS });

    expect(res.body.rows[0].write).toBeUndefined();
  });

  it('total は全件、rows は limit を指定しなければ既定 100 件に丸まる', async () => {
    await seedManyMatching(150);

    const res = await request(app)
      .post('/api/inbox/apply/plan')
      .send({ filter: {}, options: DEFAULT_OPTIONS });

    expect(res.status).toBe(200);
    expect(res.body.total).toBe(150);
    expect(res.body.rows).toHaveLength(100);
    expect(res.body.offset).toBe(0);
  });

  it('offset/limit でページを切り出す', async () => {
    await seedManyMatching(5);

    const res = await request(app)
      .post('/api/inbox/apply/plan')
      .send({ filter: {}, options: DEFAULT_OPTIONS, offset: 2, limit: 2 });

    expect(res.status).toBe(200);
    expect(res.body.total).toBe(5);
    expect(res.body.offset).toBe(2);
    expect(res.body.rows).toHaveLength(2);
  });

  // 丸めの境界は下の unit test が直接見る。ここは HTTP 経由で「大きすぎる limit を渡しても
  // エラーにならず、実際にある分だけ返る」ことだけ。500 件規模が通ること自体は
  // `helpers/inbox/applyPlan.test.ts` が実 DB で固定している（変数上限の回帰防止）
  it('limit に上限を超える値を渡してもエラーにならず、実際にある分だけ返す', async () => {
    await seedManyMatching(3);

    const res = await request(app)
      .post('/api/inbox/apply/plan')
      .send({ filter: {}, options: DEFAULT_OPTIONS, limit: 99999 });

    expect(res.status).toBe(200);
    expect(res.body.total).toBe(3);
    expect(res.body.rows).toHaveLength(3);
  });
});

describe('resolveLimit（limit の丸め）', () => {
  it('未指定なら既定 100 件', () => {
    expect(resolveLimit(undefined)).toBe(PLAN_PAGE_LIMITS.defaultLimit);
  });

  it('上限（500）以下ならそのまま', () => {
    expect(resolveLimit(50)).toBe(50);
    expect(resolveLimit(500)).toBe(500);
  });

  it('上限（500）を超えたら 500 に丸める', () => {
    expect(resolveLimit(99999)).toBe(PLAN_PAGE_LIMITS.maxLimit);
  });
});

describe('POST /api/inbox/apply', () => {
  it('タスクを起こし、裏で反映してバックアップを残す', async () => {
    await seedMatching('RJ01', '採録の題名');

    const res = await request(app)
      .post('/api/inbox/apply')
      .send({ filter: {}, options: DEFAULT_OPTIONS, backup: true });

    expect(res.status).toBe(202);
    expect(res.body.taskId).toBe(APPLY_TASK_ID);

    await waitForTask();

    const after = await db.content.findFirst({ where: { platformId, externalId: 'RJ01' } });
    expect(after?.title).toBe('採録の題名');

    const task = registry.get(APPLY_TASK_ID);
    expect(task?.status).toBe('succeeded');
    expect(task?.summary).toBe('適用 1 件 / スキップ 0 件');
    expect(fs.readdirSync(path.join(dataDir, 'backups'))).toHaveLength(1);
  });

  it('完了したら inbox の合図を 1 回出す（origin は渡さない）', async () => {
    await seedMatching('RJ01', '採録の題名');
    const publish = vi.spyOn(serverEvents, 'publish');

    await request(app)
      .post('/api/inbox/apply')
      .send({ filter: {}, options: DEFAULT_OPTIONS, backup: false });
    await waitForTask();

    expect(registry.get(APPLY_TASK_ID)?.status).toBe('succeeded');
    expect(publish).toHaveBeenCalledTimes(1);
    expect(publish).toHaveBeenCalledWith('inbox');
    publish.mockRestore();
  });

  it('失敗しても inbox の合図を出す', async () => {
    await seedMatching('RJ01', '採録の題名');
    // バックアップ作成を失敗させる（dataDir を通常ファイルに置き換える）
    fs.rmSync(dataDir, { recursive: true, force: true });
    fs.writeFileSync(dataDir, 'not a directory');
    const publish = vi.spyOn(serverEvents, 'publish');

    await request(app)
      .post('/api/inbox/apply')
      .send({ filter: {}, options: DEFAULT_OPTIONS, backup: true });
    await waitForTask();

    expect(registry.get(APPLY_TASK_ID)?.status).toBe('failed');
    expect(publish).toHaveBeenCalledTimes(1);
    expect(publish).toHaveBeenCalledWith('inbox');
    publish.mockRestore();
  });

  it('上書きモードで backup: false は 400（バックアップ無しで書き換えさせない）', async () => {
    await seedMatching('RJ01', '採録の題名');

    const res = await request(app)
      .post('/api/inbox/apply')
      .send({ filter: {}, options: { fields: ALL_FIELDS, overwrite: true }, backup: false });

    expect(res.status).toBe(400);
    expect(registry.get(APPLY_TASK_ID)).toBeNull();
  });

  it('同じ種類のタスクが走っている間は二重に開始できない', async () => {
    registry.start(
      { id: APPLY_TASK_ID, label: '採録の一括反映' },
      () => new Promise<string>(() => {})
    );

    const res = await request(app)
      .post('/api/inbox/apply')
      .send({ filter: {}, options: DEFAULT_OPTIONS, backup: false });

    expect(res.status).toBe(409);
  });
});

describe('POST /api/inbox/apply — 件数の内訳と直近の記録', () => {
  it('counters に applied / skipped と skip:<理由> が入る', async () => {
    await seedApplyAndSkipRows();

    const res = await request(app)
      .post('/api/inbox/apply')
      .send({ filter: {}, options: DEFAULT_OPTIONS, backup: false });
    expect(res.status).toBe(202);
    await waitForTask();

    const task = registry.get(APPLY_TASK_ID);
    expect(task?.counters).toContainEqual({ key: 'applied', label: '適用', count: 1 });
    expect(task?.counters).toContainEqual({ key: 'skipped', label: 'スキップ', count: 1 });
    expect(task?.counters).toContainEqual({
      key: 'skip:入れるものがありません',
      label: '入れるものがありません',
      count: 1
    });
  });

  it('recent に適用/スキップした行の題名と要約が新しい順で入る', async () => {
    await seedApplyAndSkipRows();

    await request(app)
      .post('/api/inbox/apply')
      .send({ filter: {}, options: DEFAULT_OPTIONS, backup: false });
    await waitForTask();

    // RJ01（適用）→ RJ02（スキップ）の順に処理されるので、新しい順は RJ02 が先
    expect(registry.get(APPLY_TASK_ID)?.recent).toEqual([
      { title: '人が付けた題名', detail: 'スキップ · 入れるものがありません' },
      { title: '既存の作品', detail: 'シリーズ シリーズX' }
    ]);
  });

  // registry.start へ costs を渡す配線は routes/inbox/apply.ts 側の担当（今回は範囲外）。
  // ここでは runApplyTask 自体が実測を報告し、ETA が育つことを直接確かめる
  it('costs の宣言があれば running 中に ETA が数値になる（暫定値は実測で置き換わる）', async () => {
    await seedApplyAndSkipRows();
    const collected = await db.collectedMetadata.findFirstOrThrow({
      where: { platformId, externalId: 'RJ01' }
    });

    const started = registry.start(
      { id: APPLY_TASK_ID, label: APPLY_TASK_LABEL, costs: APPLY_STEP_COSTS },
      (ctx) => runApplyTask(ctx, db, dataDir, [collected.id], DEFAULT_OPTIONS, false)
    );

    // ctx.setSteps は run の同期区間で呼ばれるため、start() が返った時点で
    // 既に見積もりが立っている（暫定値 = priorMs。実測が無くても null にはならない）
    expect(started.status).toBe('running');
    expect(typeof started.etaMs).toBe('number');

    await waitForTask();
    expect(registry.get(APPLY_TASK_ID)?.status).toBe('succeeded');
  });
});
