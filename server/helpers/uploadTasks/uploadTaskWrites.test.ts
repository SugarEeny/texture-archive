// @vitest-environment node
/**
 * uploadTaskWrites の DB 結合テスト。upload_tasks を無条件 deleteMany するため
 * 専用 numbered DB（test258）を使う。
 */
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import * as fs from 'fs';
import os from 'os';
import path from 'path';
import { createTestDb } from '../../test/createTestApp';
import { HttpError } from '../HttpError';
import { defaultAppSettings } from '../appSettings/defaults';
import { writeAppSettings } from '../appSettings/store';
import {
  applyUploadTaskEventById,
  closeAbandonedUploadTasks,
  closeFinalizingOnStartup,
  createUploadTask,
  purgeExpiredUploadTasks,
  readTaskRetentionDays
} from './uploadTaskWrites';
import type { CreateUploadTaskInput } from './uploadTaskSchema';

const db = createTestDb('test258.db');
const NOW = new Date('2026-11-21T00:00:00Z');
const DAY = 24 * 60 * 60 * 1000;
const alice = { id: 'user-alice', username: 'alice' };
const bob = { id: 'user-bob', username: 'bob' };

function input(id: string, over: Partial<CreateUploadTaskInput> = {}): CreateUploadTaskInput {
  return {
    id,
    contentId: null,
    title: '作品',
    contentTypeId: 'manga',
    mode: 'create',
    slots: [
      {
        type: 'main',
        label: null,
        files: [{ name: 'a.cbz', size: 100 }],
        omittedCount: 4
      }
    ],
    startedAt: NOW.toISOString(),
    ...over
  };
}

async function seedRow(id: string, over: Record<string, unknown> = {}) {
  return db.uploadTask.create({
    data: {
      id,
      userId: alice.id,
      usernameSnapshot: 'alice',
      titleSnapshot: 't',
      mode: 'create',
      status: 'uploading',
      fileCount: 1,
      totalBytes: 1n,
      slotsJson: '[]',
      startedAt: NOW,
      heartbeatAt: NOW,
      ...over
    }
  });
}

beforeEach(async () => {
  await db.uploadTask.deleteMany();
  for (const u of [alice, bob]) {
    await db.user.upsert({
      where: { id: u.id },
      update: {},
      create: { id: u.id, username: u.username, passwordHash: 'x' }
    });
  }
});

afterAll(async () => {
  await db.uploadTask.deleteMany();
  await db.$disconnect();
});

describe('createUploadTask', () => {
  it('queued で作り、件数・合計・スナップショットを入れる', async () => {
    const { task, created } = await createUploadTask(db, alice, input('c1'), {
      retentionDays: 365,
      now: NOW
    });
    expect(created).toBe(true);
    expect(task).toMatchObject({
      status: 'queued',
      progress: 0,
      userId: alice.id,
      usernameSnapshot: 'alice',
      titleSnapshot: '作品',
      fileCount: 5,
      totalBytes: 100n,
      finishedAt: null
    });
    expect(task.heartbeatAt).toEqual(NOW);
  });

  it('同じ id・同じユーザーなら既存を返し、行は増えない（冪等）', async () => {
    await createUploadTask(db, alice, input('c2'), { retentionDays: 365, now: NOW });
    await applyUploadTaskEventById(db, 'c2', { type: 'started' }, { now: NOW });
    const again = await createUploadTask(db, alice, input('c2', { title: '別題' }), {
      retentionDays: 365,
      now: NOW
    });
    expect(again.created).toBe(false);
    expect(again.task.status).toBe('uploading');
    expect(again.task.titleSnapshot).toBe('作品');
    expect(await db.uploadTask.count()).toBe(1);
  });

  it('他人の同じ id は 409', async () => {
    await createUploadTask(db, alice, input('c3'), { retentionDays: 365, now: NOW });
    const err = await createUploadTask(db, bob, input('c3'), {
      retentionDays: 365,
      now: NOW
    }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(HttpError);
    expect((err as HttpError).status).toBe(409);
  });

  it('同時に同じ id が来ても 1 行だけ作られ、両方が成功する', async () => {
    const run = () => createUploadTask(db, alice, input('c4'), { retentionDays: 365, now: NOW });
    const results = await Promise.all([run(), run(), run()]);
    expect(results.filter((r) => r.created)).toHaveLength(1);
    expect(await db.uploadTask.count()).toBe(1);
  });

  it('存在しない作品 id は結ばずに作る（FK で落とさない）', async () => {
    const { task } = await createUploadTask(db, alice, input('c5', { contentId: 99999999 }), {
      retentionDays: 365,
      now: NOW
    });
    expect(task.contentId).toBeNull();
  });

  it('totalBytes を送れば合計を上書きし、2 GiB 超でも欠けない', async () => {
    const big = 5 * 1024 * 1024 * 1024;
    const { task } = await createUploadTask(db, alice, input('c6', { totalBytes: big }), {
      retentionDays: 365,
      now: NOW
    });
    expect(task.totalBytes).toBe(BigInt(big));
  });

  it('作成時に保持日数より古い終了済みの行だけ消す', async () => {
    await seedRow('old', { status: 'completed', finishedAt: new Date(NOW.getTime() - 31 * DAY) });
    await seedRow('fresh', { status: 'failed', finishedAt: new Date(NOW.getTime() - 29 * DAY) });
    await seedRow('running', { heartbeatAt: new Date(NOW.getTime() - 400 * DAY) });
    await createUploadTask(db, alice, input('c7'), { retentionDays: 30, now: NOW });
    const ids = (await db.uploadTask.findMany({ select: { id: true } })).map((r) => r.id).sort();
    expect(ids).toEqual(['c7', 'fresh', 'running']);
  });
});

describe('purgeExpiredUploadTasks', () => {
  it('境界ちょうどは残し、それより古いものを消す', async () => {
    await seedRow('edge', { status: 'completed', finishedAt: new Date(NOW.getTime() - 10 * DAY) });
    await seedRow('over', {
      status: 'completed',
      finishedAt: new Date(NOW.getTime() - 10 * DAY - 1)
    });
    expect(await purgeExpiredUploadTasks(db, 10, NOW)).toBe(1);
    expect(await db.uploadTask.findUnique({ where: { id: 'edge' } })).not.toBeNull();
  });
});

describe('applyUploadTaskEventById', () => {
  it('遷移を書き、heartbeatAt を進める。終了で finishedAt が入る', async () => {
    await seedRow('e1', { status: 'queued' });
    const later = new Date(NOW.getTime() + 1000);
    const r = await applyUploadTaskEventById(db, 'e1', { type: 'cancelled' }, { now: later });
    expect(r).toMatchObject({ found: true, applied: true });
    const row = await db.uploadTask.findUniqueOrThrow({ where: { id: 'e1' } });
    expect(row.status).toBe('cancelled');
    expect(row.finishedAt).toEqual(later);
    expect(row.heartbeatAt).toEqual(later);
  });

  it('progress は進捗だけ更新する', async () => {
    await seedRow('e2');
    await applyUploadTaskEventById(db, 'e2', { type: 'progress', progress: 42 }, { now: NOW });
    const row = await db.uploadTask.findUniqueOrThrow({ where: { id: 'e2' } });
    expect(row).toMatchObject({ status: 'uploading', progress: 42 });
  });

  it('heartbeat は heartbeatAt だけ進める', async () => {
    await seedRow('e3');
    const later = new Date(NOW.getTime() + 5000);
    await applyUploadTaskEventById(db, 'e3', { type: 'heartbeat' }, { now: later });
    const row = await db.uploadTask.findUniqueOrThrow({ where: { id: 'e3' } });
    expect(row.heartbeatAt).toEqual(later);
    expect(row.status).toBe('uploading');
  });

  it('受け付けない遷移は書かず applied=false（finalizing を cancelled で上書きしない）', async () => {
    await seedRow('e4', { status: 'finalizing' });
    const r = await applyUploadTaskEventById(db, 'e4', { type: 'cancelled' }, { now: NOW });
    expect(r).toMatchObject({ found: true, applied: false });
    const row = await db.uploadTask.findUniqueOrThrow({ where: { id: 'e4' } });
    expect(row.status).toBe('finalizing');
  });

  it('retried で failed を queued に戻し finishedAt を null にする', async () => {
    await seedRow('e5', {
      status: 'failed',
      errorCode: 'abandoned',
      errorMessage: 'x',
      finishedAt: NOW
    });
    await applyUploadTaskEventById(db, 'e5', { type: 'retried' }, { now: NOW });
    const row = await db.uploadTask.findUniqueOrThrow({ where: { id: 'e5' } });
    expect(row).toMatchObject({
      status: 'queued',
      errorCode: null,
      errorMessage: null,
      finishedAt: null
    });
  });

  it('サーバーのイベントは finalizing → completed を書く', async () => {
    await seedRow('e6');
    await applyUploadTaskEventById(db, 'e6', { type: 'finalize_started' }, { now: NOW });
    await applyUploadTaskEventById(db, 'e6', { type: 'finalize_succeeded' }, { now: NOW });
    const row = await db.uploadTask.findUniqueOrThrow({ where: { id: 'e6' } });
    expect(row).toMatchObject({ status: 'completed', progress: 100 });
    expect(row.finishedAt).toEqual(NOW);
  });

  it('finalize_succeeded の結果は bookmarkResultJson に保存される', async () => {
    await seedRow('e6b');
    const bookmarkResult = {
      carried: { sameName: 0, hash: 2, singleFile: 0 },
      deleted: 1,
      deletedItems: [],
      carriedItems: [],
      others: { carried: 0, deleted: 0 }
    };
    await applyUploadTaskEventById(
      db,
      'e6b',
      { type: 'finalize_succeeded', bookmarkResult },
      { now: NOW }
    );
    const row = await db.uploadTask.findUniqueOrThrow({ where: { id: 'e6b' } });
    expect(JSON.parse(row.bookmarkResultJson ?? 'null')).toEqual(bookmarkResult);
  });

  it('存在しない id / 他人の行は found=false（存在を漏らさない）', async () => {
    await seedRow('e7');
    expect(await applyUploadTaskEventById(db, 'nope', { type: 'started' })).toEqual({
      found: false
    });
    expect(
      await applyUploadTaskEventById(db, 'e7', { type: 'cancelled' }, { ownerUserId: bob.id })
    ).toEqual({ found: false });
    const row = await db.uploadTask.findUniqueOrThrow({ where: { id: 'e7' } });
    expect(row.status).toBe('uploading');
  });
});

describe('closeAbandonedUploadTasks', () => {
  it('heartbeat が 24 時間を超えた未終了だけ abandoned で締める', async () => {
    const stale = new Date(NOW.getTime() - 24 * 60 * 60 * 1000 - 1);
    const edge = new Date(NOW.getTime() - 24 * 60 * 60 * 1000);
    await seedRow('stale', { heartbeatAt: stale });
    await seedRow('edge', { heartbeatAt: edge });
    await seedRow('done', { status: 'completed', finishedAt: stale, heartbeatAt: stale });
    expect(await closeAbandonedUploadTasks(db, NOW)).toBe(1);
    const row = await db.uploadTask.findUniqueOrThrow({ where: { id: 'stale' } });
    expect(row).toMatchObject({
      status: 'failed',
      errorCode: 'abandoned',
      errorMessage: 'ブラウザが閉じられたため終わりませんでした'
    });
    expect(row.finishedAt).toEqual(NOW);
    expect((await db.uploadTask.findUniqueOrThrow({ where: { id: 'edge' } })).status).toBe(
      'uploading'
    );
    expect((await db.uploadTask.findUniqueOrThrow({ where: { id: 'done' } })).status).toBe(
      'completed'
    );
  });

  it('締めた行は retried で開き直せる', async () => {
    await seedRow('re', { heartbeatAt: new Date(NOW.getTime() - 2 * DAY) });
    await closeAbandonedUploadTasks(db, NOW);
    const r = await applyUploadTaskEventById(db, 're', { type: 'retried' }, { now: NOW });
    expect(r).toMatchObject({ applied: true });
  });
});

describe('closeFinalizingOnStartup', () => {
  it('finalizing だけを全件 server_restarted で締める', async () => {
    await seedRow('f1', { status: 'finalizing' });
    await seedRow('f2', { status: 'finalizing' });
    await seedRow('u1', { status: 'uploading' });
    expect(await closeFinalizingOnStartup(db, NOW)).toBe(2);
    const f1 = await db.uploadTask.findUniqueOrThrow({ where: { id: 'f1' } });
    expect(f1).toMatchObject({ status: 'failed', errorCode: 'server_restarted' });
    expect(f1.finishedAt).toEqual(NOW);
    expect((await db.uploadTask.findUniqueOrThrow({ where: { id: 'u1' } })).status).toBe(
      'uploading'
    );
  });
});

describe('readTaskRetentionDays', () => {
  it('設定ファイルが無ければ既定の 365、あればその値（読み直す）', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-retention-'));
    try {
      expect(await readTaskRetentionDays(dir)).toBe(365);
      await writeAppSettings(dir, {
        ...defaultAppSettings,
        uploads: { ...defaultAppSettings.uploads, taskHistoryRetentionDays: 30 }
      });
      expect(await readTaskRetentionDays(dir)).toBe(30);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
