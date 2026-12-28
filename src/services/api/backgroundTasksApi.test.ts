import { describe, it, expect, vi, beforeEach } from 'vitest';

// 丸ごとモックにすると同じモジュールの ApiError まで消えてエラー経路で落ちる（docs/lessons.md）
vi.mock('../apiFetch', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../apiFetch')>();
  return { ...actual, apiFetch: vi.fn() };
});

import { apiFetch, ApiError } from '../apiFetch';
import { backgroundTasksApi } from './backgroundTasksApi';
import type { TaskSnapshot } from '../../types/backgroundTasks';

const mockApiFetch = vi.mocked(apiFetch);

function okJson(body: unknown, status = 200): Response {
  return { ok: true, status, json: async () => body } as Response;
}
function errJson(status: number, body: unknown): Response {
  return { ok: false, status, json: async () => body } as Response;
}
function lastCall() {
  const [url, init] = mockApiFetch.mock.calls[0];
  return { url: String(url), init: init as RequestInit | undefined };
}

const task: TaskSnapshot = {
  id: 'fingerprint-backfill',
  label: '指紋の計算',
  status: 'running',
  done: 3,
  total: 10,
  steps: [{ key: 'image', label: '画像', done: 3, total: 10 }],
  detail: '作品A',
  startedAt: '2026-01-01T00:00:00.000Z',
  finishedAt: null,
  etaMs: 1000,
  failures: [],
  failureCount: 0,
  summary: null,
  counters: [],
  recent: []
};

beforeEach(() => {
  mockApiFetch.mockReset();
});

describe('listBackgroundTasks', () => {
  it('tasks の中身を返す', async () => {
    mockApiFetch.mockResolvedValue(okJson({ tasks: [task] }));
    await expect(backgroundTasksApi.listBackgroundTasks()).resolves.toEqual([task]);
    expect(lastCall().url).toContain('/background-tasks');
  });

  it('失敗したらサーバの文言つき ApiError を投げる', async () => {
    mockApiFetch.mockResolvedValue(errJson(403, { error: '管理者権限が必要です' }));
    await expect(backgroundTasksApi.listBackgroundTasks()).rejects.toMatchObject({
      status: 403,
      message: '管理者権限が必要です'
    });
  });

  // 呼び出し側が文言マッチ無しで分岐できるよう status は必ず載せる（docs/lessons.md）
  it('本文が読めなくても status を保った ApiError になる', async () => {
    mockApiFetch.mockResolvedValue({
      ok: false,
      status: 500,
      json: async () => {
        throw new Error('not json');
      }
    } as unknown as Response);
    const err = await backgroundTasksApi.listBackgroundTasks().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).status).toBe(500);
  });
});

describe('cancelBackgroundTask', () => {
  it('POST で中断を要求する', async () => {
    mockApiFetch.mockResolvedValue(okJson({ task }));
    await expect(backgroundTasksApi.cancelBackgroundTask('fingerprint-backfill')).resolves.toEqual(
      task
    );

    const { url, init } = lastCall();
    expect(url).toContain('/background-tasks/fingerprint-backfill/cancel');
    expect(init?.method).toBe('POST');
  });

  it('種類キーを URL エスケープする', async () => {
    mockApiFetch.mockResolvedValue(okJson({ task: null }));
    await backgroundTasksApi.cancelBackgroundTask('a/b');
    expect(lastCall().url).toContain('/background-tasks/a%2Fb/cancel');
  });

  it('走っていなければ 404 を投げる', async () => {
    mockApiFetch.mockResolvedValue(errJson(404, { error: '実行中のタスクが見つかりません' }));
    await expect(backgroundTasksApi.cancelBackgroundTask('x')).rejects.toMatchObject({
      status: 404
    });
  });
});

describe('dismissBackgroundTask', () => {
  it('DELETE で破棄する', async () => {
    mockApiFetch.mockResolvedValue({ ok: true, status: 204 } as Response);
    await expect(
      backgroundTasksApi.dismissBackgroundTask('fingerprint-backfill')
    ).resolves.toBeUndefined();

    const { url, init } = lastCall();
    expect(url).toContain('/background-tasks/fingerprint-backfill');
    expect(init?.method).toBe('DELETE');
  });

  it('走行中の破棄は 409 を投げる', async () => {
    mockApiFetch.mockResolvedValue(errJson(409, { error: '実行中のタスクは破棄できません' }));
    await expect(backgroundTasksApi.dismissBackgroundTask('x')).rejects.toMatchObject({
      status: 409,
      message: '実行中のタスクは破棄できません'
    });
  });
});
