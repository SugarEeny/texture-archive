import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../apiFetch', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../apiFetch')>();
  return { ...actual, apiFetch: vi.fn() };
});

import { apiFetch, ApiError } from '../apiFetch';
import { uploadTasksApi } from './uploadTasksApi';

const mockApiFetch = vi.mocked(apiFetch);

function okJson(body: unknown): Response {
  return { ok: true, status: 200, json: async () => body } as Response;
}
function errJson(status: number, body: unknown): Response {
  return { ok: false, status, json: async () => body } as Response;
}
function lastCall() {
  const [url, init] = mockApiFetch.mock.calls[0];
  return { url: String(url), init: init as RequestInit | undefined };
}

beforeEach(() => {
  mockApiFetch.mockReset();
});

describe('uploadTasksApi.listUploadTasks', () => {
  it('scope だけ指定すると他のキーはクエリに載せない', async () => {
    mockApiFetch.mockResolvedValue(okJson({ tasks: [] }));
    await uploadTasksApi.listUploadTasks({ scope: 'active' });
    expect(lastCall().url).toBe('/api/upload-tasks?scope=active');
  });

  it('result / userId / cursor / limit をクエリに載せる', async () => {
    mockApiFetch.mockResolvedValue(okJson({ tasks: [] }));
    await uploadTasksApi.listUploadTasks({
      scope: 'history',
      result: 'failed',
      userId: 'u 1',
      cursor: 'abc',
      limit: 50
    });
    const q = new URL(lastCall().url, 'http://x').searchParams;
    expect(q.get('scope')).toBe('history');
    expect(q.get('result')).toBe('failed');
    expect(q.get('userId')).toBe('u 1');
    expect(q.get('cursor')).toBe('abc');
    expect(q.get('limit')).toBe('50');
  });

  it('result=all は送らない', async () => {
    mockApiFetch.mockResolvedValue(okJson({ tasks: [] }));
    await uploadTasksApi.listUploadTasks({ scope: 'history', result: 'all' });
    expect(lastCall().url).toBe('/api/upload-tasks?scope=history');
  });

  it('失敗時は ApiError（status とサーバーの error 文言）', async () => {
    mockApiFetch.mockResolvedValue(errJson(500, { error: 'boom' }));
    await expect(uploadTasksApi.listUploadTasks({ scope: 'active' })).rejects.toMatchObject({
      status: 500,
      message: 'boom'
    });
    mockApiFetch.mockResolvedValue(errJson(500, null));
    await expect(uploadTasksApi.listUploadTasks({ scope: 'active' })).rejects.toBeInstanceOf(
      ApiError
    );
  });
});

describe('uploadTasksApi.createUploadTask / postUploadTaskEvent', () => {
  it('作成は POST /upload-tasks に JSON を送る', async () => {
    mockApiFetch.mockResolvedValue(okJson({}));
    await uploadTasksApi.createUploadTask({
      id: 'j1',
      contentId: 1,
      title: 't',
      contentTypeId: null,
      mode: 'create',
      slots: [],
      startedAt: '2026-11-21T00:00:00.000Z'
    });
    const { url, init } = lastCall();
    expect(url).toBe('/api/upload-tasks');
    expect(init?.method).toBe('POST');
    expect(JSON.parse(String(init?.body)).id).toBe('j1');
  });

  it('イベントは POST /upload-tasks/:id/events（id はエンコード）', async () => {
    mockApiFetch.mockResolvedValue(okJson({}));
    await uploadTasksApi.postUploadTaskEvent('a/b', { type: 'progress', progress: 42 });
    const { url, init } = lastCall();
    expect(url).toBe('/api/upload-tasks/a%2Fb/events');
    expect(JSON.parse(String(init?.body))).toEqual({ type: 'progress', progress: 42 });
  });

  it('イベントの失敗は ApiError で投げる', async () => {
    mockApiFetch.mockResolvedValue(errJson(404, { error: 'none' }));
    await expect(
      uploadTasksApi.postUploadTaskEvent('x', { type: 'started' })
    ).rejects.toMatchObject({ status: 404 });
  });
});
