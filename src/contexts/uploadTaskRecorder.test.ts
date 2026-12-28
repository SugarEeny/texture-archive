import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../services/api/uploadTasksApi', () => ({
  uploadTasksApi: {
    listUploadTasks: vi.fn(),
    createUploadTask: vi.fn(),
    postUploadTaskEvent: vi.fn()
  }
}));
vi.mock('../utils/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

import { uploadTasksApi } from '../services/api/uploadTasksApi';
import { logger } from '../utils/logger';
import {
  recordUploadTaskCreated,
  recordUploadTaskEvent,
  resetUploadTaskRecorderForTest
} from './uploadTaskRecorder';

const api = vi.mocked(uploadTasksApi);
const flush = () => new Promise((r) => setTimeout(r, 0));

const body = {
  id: 'j1',
  contentId: 1,
  title: 't',
  contentTypeId: null,
  mode: 'create' as const,
  slots: [],
  startedAt: '2026-11-21T00:00:00.000Z'
};

beforeEach(() => {
  vi.clearAllMocks();
  resetUploadTaskRecorderForTest();
  api.createUploadTask.mockResolvedValue(undefined);
  api.postUploadTaskEvent.mockResolvedValue(undefined);
});

describe('uploadTaskRecorder', () => {
  it('作成が終わるまで同じタスクのイベントを待たせる', async () => {
    let finishCreate: () => void = () => {};
    api.createUploadTask.mockReturnValue(new Promise<void>((r) => (finishCreate = r)));
    recordUploadTaskCreated(body);
    recordUploadTaskEvent('j1', { type: 'started' });
    await flush();
    expect(api.postUploadTaskEvent).not.toHaveBeenCalled();
    finishCreate();
    await flush();
    expect(api.postUploadTaskEvent).toHaveBeenCalledWith('j1', { type: 'started' });
  });

  it('同じタスクのイベントは呼んだ順に直列で送る', async () => {
    const order: string[] = [];
    let release: () => void = () => {};
    api.postUploadTaskEvent.mockImplementation(async (_id, e) => {
      order.push(`start:${e.type}`);
      if (e.type === 'paused') await new Promise<void>((r) => (release = r));
      order.push(`end:${e.type}`);
    });
    recordUploadTaskEvent('j1', { type: 'paused' });
    recordUploadTaskEvent('j1', { type: 'resumed' });
    await flush();
    expect(order).toEqual(['start:paused']);
    release();
    await flush();
    expect(order).toEqual(['start:paused', 'end:paused', 'start:resumed', 'end:resumed']);
  });

  it('別のタスクは待たせない', async () => {
    api.createUploadTask.mockReturnValue(new Promise<void>(() => {}));
    recordUploadTaskCreated(body);
    recordUploadTaskEvent('j2', { type: 'heartbeat' });
    await flush();
    expect(api.postUploadTaskEvent).toHaveBeenCalledWith('j2', { type: 'heartbeat' });
  });

  it('失敗は握って logger.warn に残し、後続は止めない', async () => {
    api.createUploadTask.mockRejectedValue(new Error('down'));
    recordUploadTaskCreated(body);
    recordUploadTaskEvent('j1', { type: 'started' });
    await flush();
    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(api.postUploadTaskEvent).toHaveBeenCalledTimes(1);
  });

  // 取り消して作品も消すとき、記録が cancelled になってから削除する（サーバーの削除ガードが
  // 進行中の記録を見て 409 にするため）。待てるように送信の終わりを返す
  it('イベントの送信が終わると解決する Promise を返す', async () => {
    let release!: () => void;
    api.postUploadTaskEvent.mockReturnValue(new Promise<void>((r) => (release = r)));
    const done = vi.fn();
    void recordUploadTaskEvent('j1', { type: 'cancelled' }).then(done);
    await flush();
    expect(done).not.toHaveBeenCalled();
    release();
    await flush();
    expect(done).toHaveBeenCalled();
  });

  it('送信に失敗しても Promise は reject しない', async () => {
    api.postUploadTaskEvent.mockRejectedValue(new Error('x'));
    await expect(recordUploadTaskEvent('j1', { type: 'cancelled' })).resolves.toBeUndefined();
  });
});
