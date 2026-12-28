// @vitest-environment node
/**
 * uploadTaskQueries の DB 結合テスト。upload_tasks を無条件 deleteMany するため
 * 専用 numbered DB（test259）を使う。
 */
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestDb } from '../../test/createTestApp';
import { HttpError } from '../HttpError';
import {
  ACTIVE_TASKS_LIMIT,
  listActiveUploadTasks,
  listHistoryUploadTasks
} from './uploadTaskQueries';

const db = createTestDb('test259.db');
const T0 = new Date('2026-11-01T00:00:00Z').getTime();
const alice = { id: 'q-alice', username: 'alice' };
const bob = { id: 'q-bob', username: 'bob' };

async function seed(id: string, over: Record<string, unknown> = {}) {
  return db.uploadTask.create({
    data: {
      id,
      userId: alice.id,
      usernameSnapshot: 'alice',
      titleSnapshot: `題-${id}`,
      mode: 'create',
      status: 'completed',
      fileCount: 1,
      totalBytes: 3_000_000_000n,
      slotsJson: '[]',
      startedAt: new Date(T0),
      heartbeatAt: new Date(T0),
      finishedAt: new Date(T0),
      ...over
    }
  });
}

const at = (sec: number) => new Date(T0 + sec * 1000);

async function allPages(opts: {
  limit: number;
  result?: 'all' | 'completed' | 'failed' | 'cancelled';
  userId?: string;
}) {
  const ids: string[] = [];
  let cursor: string | undefined;
  for (let i = 0; i < 50; i++) {
    const res = await listHistoryUploadTasks(db, { ...opts, cursor });
    ids.push(...res.tasks.map((t) => t.id));
    if (!res.nextCursor) return ids;
    cursor = res.nextCursor;
  }
  throw new Error('ページングが終わらない');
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

describe('listActiveUploadTasks', () => {
  it('未終了だけを新しい開始順で返し、終了済みは含めない', async () => {
    await seed('a-old', { status: 'uploading', finishedAt: null, startedAt: at(1) });
    await seed('a-new', { status: 'queued', finishedAt: null, startedAt: at(2) });
    await seed('done', { status: 'completed' });
    const res = await listActiveUploadTasks(db);
    expect(res.tasks.map((t) => t.id)).toEqual(['a-new', 'a-old']);
    expect(res.total).toBe(2);
    expect(res.nextCursor).toBeNull();
  });

  it('上限 100 件で切るが total は全件数', async () => {
    await db.uploadTask.createMany({
      data: Array.from({ length: ACTIVE_TASKS_LIMIT + 5 }, (_, i) => ({
        id: `m-${String(i).padStart(3, '0')}`,
        userId: alice.id,
        usernameSnapshot: 'alice',
        titleSnapshot: 't',
        mode: 'create',
        status: 'uploading',
        fileCount: 1,
        totalBytes: 1n,
        slotsJson: '[]',
        startedAt: at(i),
        heartbeatAt: at(i)
      }))
    });
    const res = await listActiveUploadTasks(db);
    expect(res.tasks).toHaveLength(ACTIVE_TASKS_LIMIT);
    expect(res.total).toBe(ACTIVE_TASKS_LIMIT + 5);
  });

  it('userId で絞り込む。DTO は BigInt を Number にする', async () => {
    await seed('mine', { status: 'uploading', finishedAt: null });
    await seed('theirs', {
      status: 'uploading',
      finishedAt: null,
      userId: bob.id,
      usernameSnapshot: 'bob'
    });
    const res = await listActiveUploadTasks(db, { userId: alice.id });
    expect(res.tasks.map((t) => t.id)).toEqual(['mine']);
    expect(res.tasks[0].totalBytes).toBe(3_000_000_000);
    expect(res.tasks[0].username).toBe('alice');
  });
});

describe('listHistoryUploadTasks', () => {
  it('終了済みだけを finishedAt desc, id desc で返す', async () => {
    await seed('h1', { finishedAt: at(10) });
    await seed('h2', { finishedAt: at(20), status: 'failed' });
    await seed('run', { status: 'uploading', finishedAt: null });
    const res = await listHistoryUploadTasks(db, { limit: 50 });
    expect(res.tasks.map((t) => t.id)).toEqual(['h2', 'h1']);
    expect(res.nextCursor).toBeNull();
  });

  it('同じ finishedAt を含めてもページ境界で重複・抜けが出ない', async () => {
    // 同時刻を 3 グループ作り、limit 2 のページ境界が同時刻の途中を跨ぐようにする
    const expected: string[] = [];
    for (const sec of [30, 20, 10]) {
      for (const n of ['c', 'b', 'a']) {
        const id = `k-${sec}-${n}`;
        await seed(id, { finishedAt: at(sec) });
        expected.push(id);
      }
    }
    // 期待順: finishedAt desc → id desc
    expect(await allPages({ limit: 2 })).toEqual(expected);
    expect(await allPages({ limit: 4 })).toEqual(expected);
    expect(await allPages({ limit: 100 })).toEqual(expected);
  });

  it('ちょうど limit 件なら nextCursor は null', async () => {
    await seed('x1', { finishedAt: at(1) });
    await seed('x2', { finishedAt: at(2) });
    const res = await listHistoryUploadTasks(db, { limit: 2 });
    expect(res.tasks).toHaveLength(2);
    expect(res.nextCursor).toBeNull();
  });

  it('result で絞り込み、counts は絞り込みの影響を受けず total は絞り込み後', async () => {
    await seed('ok1', { finishedAt: at(1) });
    await seed('ok2', { finishedAt: at(2) });
    await seed('ng', { status: 'failed', finishedAt: at(3) });
    await seed('cx', { status: 'cancelled', finishedAt: at(4) });
    await seed('run', { status: 'uploading', finishedAt: null });
    const res = await listHistoryUploadTasks(db, { limit: 50, result: 'failed' });
    expect(res.tasks.map((t) => t.id)).toEqual(['ng']);
    expect(res.counts).toEqual({ all: 4, completed: 2, failed: 1, cancelled: 1 });
    expect(res.total).toBe(1);
    const all = await listHistoryUploadTasks(db, { limit: 50 });
    expect(all.total).toBe(4);
  });

  it('result で絞ってもページングが成り立つ', async () => {
    for (let i = 0; i < 5; i++) await seed(`f${i}`, { status: 'failed', finishedAt: at(i) });
    await seed('ok', { finishedAt: at(2) });
    expect(await allPages({ limit: 2, result: 'failed' })).toEqual(['f4', 'f3', 'f2', 'f1', 'f0']);
  });

  it('userId で絞り込み、counts もそのユーザー分だけ', async () => {
    await seed('mine', { finishedAt: at(1) });
    await seed('theirs', { finishedAt: at(2), userId: bob.id, usernameSnapshot: 'bob' });
    const res = await listHistoryUploadTasks(db, { limit: 50, userId: alice.id });
    expect(res.tasks.map((t) => t.id)).toEqual(['mine']);
    expect(res.counts.all).toBe(1);
  });

  it('不正なカーソルは 400', async () => {
    const err = await listHistoryUploadTasks(db, { limit: 10, cursor: 'zzz' }).catch(
      (e: unknown) => e
    );
    expect(err).toBeInstanceOf(HttpError);
    expect((err as HttpError).status).toBe(400);
  });

  it('作品・ユーザーが消えていてもスナップショットで返る', async () => {
    await seed('gone', { userId: null, contentId: null, usernameSnapshot: '消えた人' });
    const res = await listHistoryUploadTasks(db, { limit: 10 });
    expect(res.tasks[0]).toMatchObject({ username: '消えた人', title: '題-gone' });
  });
});
