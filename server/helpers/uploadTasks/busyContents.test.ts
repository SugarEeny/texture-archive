// @vitest-environment node
/**
 * 処理中の作品の判定とキャッシュ。upload_tasks を無条件 deleteMany するため
 * 専用 numbered DB（test262）を使う。
 */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestDb } from '../../test/createTestApp';
import { UPLOAD_TASK_MODES, UPLOAD_TASK_STATUSES } from './uploadTaskTypes';
import { applyUploadTaskEventById, createUploadTask } from './uploadTaskWrites';
import {
  getUploadPhase,
  invalidateBusyContents,
  resetBusyContentsForTest,
  uploadPhaseOf
} from './busyContents';

const db = createTestDb('test262.db');
const user = { id: 'busy-user', username: 'busy' };
const NOW = new Date('2026-11-22T00:00:00Z');

async function seedRow(id: string, contentId: number | null, mode: string, status: string) {
  return db.uploadTask.create({
    data: {
      id,
      userId: user.id,
      usernameSnapshot: user.username,
      contentId,
      titleSnapshot: 't',
      mode,
      status,
      fileCount: 1,
      totalBytes: 1n,
      slotsJson: '[]',
      startedAt: NOW,
      heartbeatAt: NOW
    }
  });
}

let contentId: number;

beforeEach(async () => {
  resetBusyContentsForTest();
  await db.uploadTask.deleteMany();
  await db.user.upsert({
    where: { id: user.id },
    update: {},
    create: { id: user.id, username: user.username, passwordHash: 'x' }
  });
  await db.contentType.upsert({
    where: { id: 'manga' },
    update: {},
    create: { id: 'manga', name: 'manga' }
  });
  contentId = (await db.content.create({ data: { title: '作品', contentTypeId: 'manga' } })).id;
});

afterAll(async () => {
  await db.uploadTask.deleteMany();
  await db.content.deleteMany({ where: { id: contentId } });
  await db.$disconnect();
});

describe('uploadPhaseOf', () => {
  for (const mode of UPLOAD_TASK_MODES) {
    for (const status of UPLOAD_TASK_STATUSES) {
      let expected: string | null = null;
      if (mode === 'create') {
        if (status === 'finalizing') expected = 'finalizing';
        else if (['queued', 'uploading', 'paused'].includes(status)) expected = 'uploading';
      } else if (mode === 'edit' && status === 'finalizing') expected = 'finalizing';
      it(`${mode} / ${status} は ${expected ?? '段階なし'}`, () => {
        expect(uploadPhaseOf({ mode, status })).toBe(expected);
      });
    }
  }
});

describe('getUploadPhase', () => {
  it('create 中は true、edit の uploading は false、finalizing は true', async () => {
    await seedRow('b1', contentId, 'create', 'uploading');
    expect(await getUploadPhase(db, contentId)).toBe('uploading');
    await db.uploadTask.deleteMany();
    await seedRow('b2', contentId, 'edit', 'uploading');
    invalidateBusyContents();
    expect(await getUploadPhase(db, contentId)).toBeNull();
    await db.uploadTask.update({ where: { id: 'b2' }, data: { status: 'finalizing' } });
    invalidateBusyContents();
    expect(await getUploadPhase(db, contentId)).toBe('finalizing');
  });

  it('同じ作品に複数行あれば finalizing を優先する', async () => {
    await seedRow('m1', contentId, 'create', 'uploading');
    await seedRow('m2', contentId, 'edit', 'finalizing');
    expect(await getUploadPhase(db, contentId)).toBe('finalizing');
  });

  it('contentId が null の行は無視する', async () => {
    await seedRow('n1', null, 'create', 'uploading');
    expect(await getUploadPhase(db, contentId)).toBeNull();
  });

  it('2 回目はクエリしない。invalidate の後は読み直す', async () => {
    const spy = vi.spyOn(db.uploadTask, 'findMany');
    await getUploadPhase(db, contentId);
    await getUploadPhase(db, contentId + 1);
    expect(spy).toHaveBeenCalledTimes(1);
    invalidateBusyContents();
    await getUploadPhase(db, contentId);
    expect(spy).toHaveBeenCalledTimes(2);
    spy.mockRestore();
  });

  it('読み込み中の並行呼び出しは 1 クエリを共有する', async () => {
    const spy = vi.spyOn(db.uploadTask, 'findMany');
    await Promise.all([getUploadPhase(db, 1), getUploadPhase(db, 2), getUploadPhase(db, 3)]);
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });

  it('読み込み中に invalidate された結果はキャッシュへ入れない', async () => {
    const pending = getUploadPhase(db, contentId);
    invalidateBusyContents();
    await pending;
    const spy = vi.spyOn(db.uploadTask, 'findMany');
    await getUploadPhase(db, contentId);
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });

  it('書き込み関数を通すと自動で無効化される（作成で true・finalize 成功で false）', async () => {
    expect(await getUploadPhase(db, contentId)).toBeNull();
    const taskId = '3f2b8c1e-5a4d-4e6f-9a7b-1c2d3e4f5b01';
    await createUploadTask(
      db,
      user,
      {
        id: taskId,
        contentId,
        title: '作品',
        contentTypeId: 'manga',
        mode: 'create',
        slots: [
          { type: 'main', label: null, files: [{ name: 'a.cbz', size: 1 }], omittedCount: 0 }
        ],
        startedAt: NOW.toISOString()
      },
      { retentionDays: 365, now: NOW }
    );
    expect(await getUploadPhase(db, contentId)).toBe('uploading');
    await applyUploadTaskEventById(db, taskId, { type: 'started' }, { now: NOW });
    expect(await getUploadPhase(db, contentId)).toBe('uploading');
    await applyUploadTaskEventById(db, taskId, { type: 'finalize_started' }, { now: NOW });
    expect(await getUploadPhase(db, contentId)).toBe('finalizing');
    await applyUploadTaskEventById(db, taskId, { type: 'finalize_succeeded' }, { now: NOW });
    expect(await getUploadPhase(db, contentId)).toBeNull();
  });
});
