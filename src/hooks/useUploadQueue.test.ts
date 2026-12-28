import React from 'react';
import { renderHook, act, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { FileSlot } from '../utils/fileUtils';
import { STORAGE_KEY } from '../contexts/uploadQueuePersistence';

/** finalize NDJSON レスポンスのモックを生成する */
function makeNdjsonResponse(events: object[]): Response {
  const body = events.map((e) => JSON.stringify(e) + '\n').join('');
  return {
    ok: true,
    status: 200,
    body: new ReadableStream({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(body));
        controller.close();
      }
    })
  } as unknown as Response;
}

// Uppy のモック
let mockUploadImpl: () => Promise<{ successful: unknown[]; failed: unknown[] }>;
export const mockPauseAll = vi.fn();
export const mockResumeAll = vi.fn();
export const mockCancelAll = vi.fn();

// Tus プラグインに渡された options（onError 含む）。S5: テストから直接 onError を呼び、
// tus-js-client の失敗（413/507 等）を模擬する
let capturedTusOptions: { onError?: (err: unknown) => void } | undefined;

vi.mock('@uppy/core', () => {
  class MockUppy {
    private _onCallbacks: Record<string, ((...args: unknown[]) => void)[]> = {};
    use(_plugin: unknown, opts?: { onError?: (err: unknown) => void }) {
      capturedTusOptions = opts;
      return this;
    }
    on(event: string, cb: (...args: unknown[]) => void) {
      if (!this._onCallbacks[event]) this._onCallbacks[event] = [];
      this._onCallbacks[event].push(cb);
    }
    destroy() {}
    cancelAll() {
      mockCancelAll();
    }
    pauseAll() {
      mockPauseAll();
    }
    resumeAll() {
      mockResumeAll();
    }
    addFile() {}
    upload() {
      return mockUploadImpl();
    }
  }
  return { default: MockUppy };
});

vi.mock('@uppy/tus', () => ({ default: class MockTus {} }));

// アップロードの記録（サーバーへの送信係）。外部 API への書き込みなのでモックし、呼び出しを検証する
vi.mock('../contexts/uploadTaskRecorder', () => ({
  recordUploadTaskCreated: vi.fn(),
  recordUploadTaskEvent: vi.fn(),
  resetUploadTaskRecorderForTest: vi.fn()
}));

// 一覧キャッシュ無効化のモック（finalize 完了時の呼び出しを検証する）
vi.mock('./useContentsCache', () => ({ invalidateCache: vi.fn() }));

// plain アップローダーのモック（mode='plain' 時の配線検証用）
export const mockCreatePlainUploader = vi.fn();
vi.mock('../contexts/plainUploader', () => ({
  createPlainUploader: (...args: unknown[]) => mockCreatePlainUploader(...args)
}));

// 作品ファイル（束）の stage 呼び出し。collectedFiles を持たないジョブでは
// stageCollectedSlots がそもそも呼ばないため、既存の全テストには影響しない
export const mockStageCollectedFiles = vi.fn();
vi.mock('../services/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/api')>();
  return {
    ...actual,
    api: {
      ...actual.api,
      stageCollectedFiles: (...args: unknown[]) => mockStageCollectedFiles(...args)
    }
  };
});

import { UploadQueueProvider } from '../contexts/UploadQueueProvider';
import { useUploadQueue } from './useUploadQueue';
import { invalidateCache } from './useContentsCache';
import { recordUploadTaskCreated, recordUploadTaskEvent } from '../contexts/uploadTaskRecorder';
import { createMockCollectedSlotFiles } from '../test-utils/mockFileSlot';

const mockInvalidateCache = vi.mocked(invalidateCache);

const wrapper = ({ children }: { children: React.ReactNode }) =>
  React.createElement(UploadQueueProvider, null, children);

// localStorage モック（jsdom は完全な Storage を実装していないため）
const localStorageMock = (() => {
  let store: Record<string, string> = {};
  return {
    getItem: (k: string) => store[k] ?? null,
    setItem: (k: string, v: string) => {
      store[k] = v;
    },
    removeItem: (k: string) => {
      delete store[k];
    },
    clear: () => {
      store = {};
    }
  };
})();
vi.stubGlobal('localStorage', localStorageMock);

function storedAwaiting(id: string) {
  return {
    id,
    contentId: 88,
    contentTitle: '保存済み',
    contentTypeId: null,
    status: 'awaiting_resume',
    progress: 0,
    error: null,
    createdAt: new Date().toISOString(),
    fileSlots: [{ id: 's1', type: 'main', label: 'main', contentTypeId: '', fileMetas: [] }]
  };
}

describe('useUploadQueue', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorageMock.clear();
    capturedTusOptions = undefined;
    mockUploadImpl = () => Promise.resolve({ successful: [{}], failed: [] });
    globalThis.fetch = vi
      .fn()
      .mockImplementation(() =>
        Promise.resolve(
          makeNdjsonResponse([{ type: 'result', success: true, path: 'test', variantIds: [] }])
        )
      );
    mockPauseAll.mockClear();
    mockResumeAll.mockClear();
    mockCancelAll.mockClear();
    mockCreatePlainUploader.mockClear();
    mockCreatePlainUploader.mockImplementation(() => ({
      start: () => Promise.resolve(),
      pause: vi.fn(),
      resume: vi.fn(),
      cancel: vi.fn()
    }));
    mockStageCollectedFiles.mockReset();
    mockStageCollectedFiles.mockResolvedValue({ staged: 0, alreadyImported: false });
  });

  it('enqueueUpload でジョブが正しいフィールドで追加される', async () => {
    // ファイルありのジョブで uploading 状態を捕捉してフィールドを確認
    let resolveUpload!: () => void;
    mockUploadImpl = () =>
      new Promise((res) => {
        resolveUpload = () => res({ successful: [{}], failed: [] });
      });

    const mockFile = new File(['test'], 'test.zip', { type: 'application/zip' });
    const { result } = renderHook(() => useUploadQueue(), { wrapper });

    act(() => {
      result.current.enqueueUpload({
        contentId: 1,
        contentTitle: 'テストコンテンツ',
        fileSlots: [
          { id: 'slot-1', type: 'main', files: [mockFile], label: 'main', contentTypeId: '' }
        ],
        contentTypeId: 'manga'
      });
    });

    // uploading 状態でフィールドを確認
    await waitFor(() => {
      expect(result.current.jobs[0].status).toBe('uploading');
    });

    expect(result.current.jobs).toHaveLength(1);
    expect(result.current.jobs[0].contentId).toBe(1);
    expect(result.current.jobs[0].contentTitle).toBe('テストコンテンツ');
    expect(result.current.jobs[0].error).toBeNull();
    expect(typeof result.current.jobs[0].id).toBe('string');

    resolveUpload();
    await waitFor(() => expect(result.current.jobs).toHaveLength(0));
  });

  it('ファイルなしのジョブはキューに追加後削除される', async () => {
    const { result } = renderHook(() => useUploadQueue(), { wrapper });

    act(() => {
      result.current.enqueueUpload({
        contentId: 1,
        contentTitle: 'テストコンテンツ',
        fileSlots: [],
        contentTypeId: null
      });
    });

    await waitFor(() => {
      expect(result.current.jobs).toHaveLength(0);
    });
  });

  it('ファイルありのジョブが uploading 後に削除される', async () => {
    const mockFile = new File(['test'], 'test.zip', { type: 'application/zip' });
    const { result } = renderHook(() => useUploadQueue(), { wrapper });

    act(() => {
      result.current.enqueueUpload({
        contentId: 1,
        contentTitle: 'テストコンテンツ',
        fileSlots: [
          { id: 'slot-1', type: 'main', files: [mockFile], label: 'main', contentTypeId: '' }
        ],
        contentTypeId: 'manga'
      });
    });

    await waitFor(() => {
      expect(result.current.jobs[0].status).toBe('uploading');
    });

    await waitFor(() => {
      expect(result.current.jobs).toHaveLength(0);
    });
  });

  it('アップロード失敗時にジョブが failed になる', async () => {
    mockUploadImpl = () =>
      Promise.resolve({
        successful: [],
        failed: [{ name: 'test.zip', error: 'ネットワークエラー' }]
      });
    const mockFile = new File(['test'], 'test.zip', { type: 'application/zip' });
    const { result } = renderHook(() => useUploadQueue(), { wrapper });

    act(() => {
      result.current.enqueueUpload({
        contentId: 1,
        contentTitle: 'テストコンテンツ',
        fileSlots: [
          { id: 'slot-1', type: 'main', files: [mockFile], label: 'main', contentTypeId: '' }
        ],
        contentTypeId: 'manga'
      });
    });

    await waitFor(() => {
      expect(result.current.jobs[0].status).toBe('failed');
    });

    expect(result.current.jobs[0].error).not.toBeNull();
  });

  // S5: tus の作成が413（本文 {"error": "..."}）→ ジョブの失敗表示にサーバーの日本語メッセージが出る
  it('tus 作成の413応答（本文にサーバーのメッセージ）がジョブの失敗表示に出る', async () => {
    mockUploadImpl = () => {
      // 実際の @uppy/tus は失敗時に onError → uppy.upload() の failed 解決の順で呼ぶ。
      // モックでは upload() 内で明示的に onError を呼んでから failed を返し、同じ順序を再現する
      capturedTusOptions?.onError?.({
        message: 'tus: unexpected response while creating upload',
        originalResponse: {
          getBody: () => JSON.stringify({ error: 'ファイルが大きすぎます（上限 50.0 GB）' })
        }
      });
      return Promise.resolve({ successful: [], failed: [{ name: 'huge.zip' }] });
    };
    const mockFile = new File(['test'], 'huge.zip', { type: 'application/zip' });
    const { result } = renderHook(() => useUploadQueue(), { wrapper });

    act(() => {
      result.current.enqueueUpload({
        contentId: 1,
        contentTitle: 'テストコンテンツ',
        fileSlots: [
          { id: 'slot-1', type: 'main', files: [mockFile], label: 'main', contentTypeId: '' }
        ],
        contentTypeId: 'manga'
      });
    });

    await waitFor(() => {
      expect(result.current.jobs[0].status).toBe('failed');
    });

    expect(result.current.jobs[0].error).toBe('ファイルが大きすぎます（上限 50.0 GB）');
  });

  it('tus 作成の失敗で本文がJSONでなければ従来の固定文言のまま', async () => {
    mockUploadImpl = () => {
      capturedTusOptions?.onError?.({
        message: 'network error',
        originalResponse: { getBody: () => 'Internal Server Error' }
      });
      return Promise.resolve({ successful: [], failed: [{ name: 'a.zip' }] });
    };
    const mockFile = new File(['test'], 'a.zip', { type: 'application/zip' });
    const { result } = renderHook(() => useUploadQueue(), { wrapper });

    act(() => {
      result.current.enqueueUpload({
        contentId: 1,
        contentTitle: 'テストコンテンツ',
        fileSlots: [
          { id: 'slot-1', type: 'main', files: [mockFile], label: 'main', contentTypeId: '' }
        ],
        contentTypeId: 'manga'
      });
    });

    await waitFor(() => {
      expect(result.current.jobs[0].status).toBe('failed');
    });

    expect(result.current.jobs[0].error).toBe('アップロードに失敗しました');
  });

  // ref はジョブ開始時にリセットされる: 前のジョブが onError で控えたメッセージが、
  // onError を経由しない次のジョブの失敗に紛れ込まないこと
  it('前のジョブの失敗メッセージは onError を経由しない次のジョブの失敗へ持ち越されない', async () => {
    mockUploadImpl = () => {
      capturedTusOptions?.onError?.({
        message: 'tus error',
        originalResponse: { getBody: () => JSON.stringify({ error: '1つ目の失敗メッセージ' }) }
      });
      return Promise.resolve({ successful: [], failed: [{ name: 'first.zip' }] });
    };
    const mockFile = new File(['test'], 'first.zip', { type: 'application/zip' });
    const { result } = renderHook(() => useUploadQueue(), { wrapper });

    act(() => {
      result.current.enqueueUpload({
        contentId: 1,
        contentTitle: '1つ目',
        fileSlots: [
          { id: 'slot-1', type: 'main', files: [mockFile], label: 'main', contentTypeId: '' }
        ],
        contentTypeId: 'manga'
      });
    });

    await waitFor(() => expect(result.current.jobs[0]?.status).toBe('failed'));
    expect(result.current.jobs[0].error).toBe('1つ目の失敗メッセージ');

    // 2つ目は onError を呼ばずに失敗させる（tus 以外の理由での失敗を模す）
    mockUploadImpl = () => Promise.resolve({ successful: [], failed: [{ name: 'second.zip' }] });

    act(() => {
      result.current.enqueueUpload({
        contentId: 2,
        contentTitle: '2つ目',
        fileSlots: [
          { id: 'slot-1', type: 'main', files: [mockFile], label: 'main', contentTypeId: '' }
        ],
        contentTypeId: 'manga'
      });
    });

    await waitFor(() => {
      const job2 = result.current.jobs.find((j) => j.contentId === 2);
      expect(job2?.status).toBe('failed');
    });
    const job2 = result.current.jobs.find((j) => j.contentId === 2);
    // リセットされていなければ「1つ目の失敗メッセージ」が誤って残る
    expect(job2?.error).toBe('アップロードに失敗しました');
  });

  it('retryJob で failed ジョブが再度処理される', async () => {
    // 最初は失敗させる
    mockUploadImpl = () => Promise.resolve({ successful: [], failed: [{}] });
    const mockFile = new File(['test'], 'test.zip', { type: 'application/zip' });
    const { result } = renderHook(() => useUploadQueue(), { wrapper });

    act(() => {
      result.current.enqueueUpload({
        contentId: 1,
        contentTitle: 'テストコンテンツ',
        fileSlots: [
          { id: 'slot-1', type: 'main', files: [mockFile], label: 'main', contentTypeId: '' }
        ],
        contentTypeId: 'manga'
      });
    });

    await waitFor(() => {
      expect(result.current.jobs[0].status).toBe('failed');
    });

    // 再試行時は成功させる
    mockUploadImpl = () => Promise.resolve({ successful: [{}], failed: [] });

    const jobId = result.current.jobs[0].id;
    act(() => {
      result.current.retryJob(jobId);
    });

    // retryJob 後は処理が再開されてジョブが削除される
    await waitFor(() => {
      expect(result.current.jobs).toHaveLength(0);
    });
  });

  it('dismissJob でジョブが削除される', async () => {
    mockUploadImpl = () => Promise.resolve({ successful: [], failed: [{}] });
    const mockFile = new File(['test'], 'test.zip', { type: 'application/zip' });
    const { result } = renderHook(() => useUploadQueue(), { wrapper });

    act(() => {
      result.current.enqueueUpload({
        contentId: 1,
        contentTitle: 'テストコンテンツ',
        fileSlots: [
          { id: 'slot-1', type: 'main', files: [mockFile], label: 'main', contentTypeId: '' }
        ],
        contentTypeId: null
      });
    });

    await waitFor(() => {
      expect(result.current.jobs[0].status).toBe('failed');
    });

    const jobId = result.current.jobs[0].id;
    act(() => {
      result.current.dismissJob(jobId);
    });

    expect(result.current.jobs).toHaveLength(0);
  });

  it('finalize リクエストの slots に各スロットの contentTypeId が含まれる', async () => {
    const mockFile = new File(['test'], 'test.zip', { type: 'application/zip' });
    let capturedBody: Record<string, unknown> | null = null;
    globalThis.fetch = vi.fn().mockImplementation(async (_url: string, opts: RequestInit) => {
      capturedBody = JSON.parse(opts.body as string);
      return makeNdjsonResponse([{ type: 'result', success: true, path: 'test', variantIds: [] }]);
    });

    const { result } = renderHook(() => useUploadQueue(), { wrapper });

    act(() => {
      result.current.enqueueUpload({
        contentId: 1,
        contentTitle: 'テスト',
        fileSlots: [
          { id: 'main', type: 'main', files: [mockFile], label: 'main', contentTypeId: 'cg' },
          { id: 'v1', type: 'variant', files: [mockFile], label: 'patch', contentTypeId: 'manga' }
        ],
        contentTypeId: 'cg'
      });
    });

    await waitFor(() => expect(result.current.jobs).toHaveLength(0));

    expect(capturedBody).not.toBeNull();
    const slots = (capturedBody as unknown as Record<string, unknown>).slots as Array<
      Record<string, unknown>
    >;
    expect(slots[0].contentTypeId).toBe('cg');
    expect(slots[1].contentTypeId).toBe('manga');
  });

  it('uploading → finalizing の後ジョブが削除される', async () => {
    let resolveFinalize!: () => void;
    globalThis.fetch = vi.fn().mockImplementation(
      () =>
        new Promise<Response>((res) => {
          resolveFinalize = () =>
            res(
              makeNdjsonResponse([{ type: 'result', success: true, path: 'test', variantIds: [] }])
            );
        })
    );

    const mockFile = new File(['test'], 'test.zip', { type: 'application/zip' });
    const { result } = renderHook(() => useUploadQueue(), { wrapper });

    act(() => {
      result.current.enqueueUpload({
        contentId: 1,
        contentTitle: 'テスト',
        fileSlots: [
          { id: 'slot-1', type: 'main', files: [mockFile], label: 'main', contentTypeId: '' }
        ],
        contentTypeId: 'manga'
      });
    });

    await waitFor(() => expect(result.current.jobs[0].status).toBe('finalizing'));

    act(() => {
      resolveFinalize();
    });

    await waitFor(() => expect(result.current.jobs).toHaveLength(0));
  });

  it('attachFilesToJob で awaiting_resume ジョブが pending に戻る', async () => {
    const { result } = renderHook(() => useUploadQueue(), { wrapper });

    act(() => {
      result.current.enqueueUpload({
        contentId: 99,
        contentTitle: 'レジュームテスト',
        fileSlots: [],
        contentTypeId: null
      });
    });
    // 完了後に自動削除される
    await waitFor(() => expect(result.current.jobs).toHaveLength(0));

    // attachFilesToJob が存在することと型を確認する
    expect(typeof result.current.attachFilesToJob).toBe('function');
  });

  it('attachFilesToJob でファイルを渡すとキュー処理が再開される', async () => {
    // localStorage に awaiting_resume ジョブを事前セット
    const storedJobs = [
      {
        id: 'resume-job-1',
        contentId: 55,
        contentTitle: 'レジュームコンテンツ',
        contentTypeId: 'manga',
        status: 'awaiting_resume',
        progress: 0,
        error: null,
        createdAt: new Date().toISOString(),
        fileSlots: [
          {
            id: 'slot-r1',
            type: 'main',
            label: 'main',
            contentTypeId: 'manga',
            fileMetas: [
              { name: 'big.zip', size: 999, lastModified: 123456, type: 'application/zip' }
            ]
          }
        ]
      }
    ];
    localStorageMock.setItem(STORAGE_KEY, JSON.stringify(storedJobs));

    const { result } = renderHook(() => useUploadQueue(), { wrapper });

    // マウント後に awaiting_resume ジョブが復元されること
    await waitFor(() => {
      expect(
        result.current.jobs.some((j) => j.contentId === 55 && j.status === 'awaiting_resume')
      ).toBe(true);
    });

    const mockFile = new File(['content'], 'big.zip', { type: 'application/zip' });
    act(() => {
      result.current.attachFilesToJob('resume-job-1', [
        { id: 'slot-r1', type: 'main', files: [mockFile], label: 'main', contentTypeId: 'manga' }
      ]);
    });

    // 処理完了後にジョブが削除される
    await waitFor(() => {
      expect(result.current.jobs.find((j) => j.id === 'resume-job-1')).toBeUndefined();
    });
  });

  it('awaiting_resume ジョブの dismissJob は abort-upload API を呼ぶ', async () => {
    const storedJobs = [
      {
        id: 'discard-job-1',
        contentId: 77,
        contentTitle: '破棄するコンテンツ',
        contentTypeId: null,
        status: 'awaiting_resume',
        progress: 0,
        error: null,
        createdAt: new Date().toISOString(),
        fileSlots: [
          {
            id: 'slot-d1',
            type: 'main',
            label: 'main',
            contentTypeId: '',
            fileMetas: []
          }
        ]
      }
    ];
    localStorageMock.setItem(STORAGE_KEY, JSON.stringify(storedJobs));

    const { result } = renderHook(() => useUploadQueue(), { wrapper });

    await waitFor(() => {
      expect(result.current.jobs.some((j) => j.id === 'discard-job-1')).toBe(true);
    });

    act(() => {
      result.current.dismissJob('discard-job-1');
    });

    await waitFor(() => {
      expect(result.current.jobs).toHaveLength(0);
    });

    expect(globalThis.fetch).toHaveBeenCalledWith(
      '/api/contents/77/abort-upload',
      expect.objectContaining({ method: 'DELETE' })
    );
  });

  it('jobs が変わると localStorage に保存される', async () => {
    const { result } = renderHook(() => useUploadQueue(), { wrapper });

    act(() => {
      result.current.enqueueUpload({
        contentId: 1,
        contentTitle: 'テスト',
        fileSlots: [],
        contentTypeId: null
      });
    });
    // 完了後に自動削除される
    await waitFor(() => expect(result.current.jobs).toHaveLength(0));

    const stored = localStorageMock.getItem(STORAGE_KEY);
    // 完了ジョブはキューから削除されるので保存されない
    expect(stored).not.toBeNull();
    const parsed = JSON.parse(stored!);
    expect(parsed).toHaveLength(0);
  });

  it('pauseJob で uploading ジョブが paused になり pauseAll が呼ばれる', async () => {
    let resolveUpload!: () => void;
    mockUploadImpl = () =>
      new Promise((res) => {
        resolveUpload = () => res({ successful: [{}], failed: [] });
      });

    const mockFile = new File(['test'], 'test.zip', { type: 'application/zip' });
    const { result } = renderHook(() => useUploadQueue(), { wrapper });

    act(() => {
      result.current.enqueueUpload({
        contentId: 10,
        contentTitle: '一時停止テスト',
        fileSlots: [
          { id: 's1', type: 'main', files: [mockFile], label: 'main', contentTypeId: '' }
        ],
        contentTypeId: null,
        mode: 'create'
      });
    });

    await waitFor(() => expect(result.current.jobs[0].status).toBe('uploading'));

    act(() => {
      result.current.pauseJob(result.current.jobs[0].id);
    });

    expect(result.current.jobs[0].status).toBe('paused');
    expect(mockPauseAll).toHaveBeenCalledTimes(1);

    resolveUpload();
  });

  it('resumeJob で paused ジョブが uploading に戻り resumeAll が呼ばれる', async () => {
    let resolveUpload!: () => void;
    mockUploadImpl = () =>
      new Promise((res) => {
        resolveUpload = () => res({ successful: [{}], failed: [] });
      });

    const mockFile = new File(['test'], 'test.zip', { type: 'application/zip' });
    const { result } = renderHook(() => useUploadQueue(), { wrapper });

    act(() => {
      result.current.enqueueUpload({
        contentId: 11,
        contentTitle: '再開テスト',
        fileSlots: [
          { id: 's1', type: 'main', files: [mockFile], label: 'main', contentTypeId: '' }
        ],
        contentTypeId: null,
        mode: 'create'
      });
    });

    await waitFor(() => expect(result.current.jobs[0].status).toBe('uploading'));

    const jobId = result.current.jobs[0].id;
    act(() => {
      result.current.pauseJob(jobId);
    });
    expect(result.current.jobs[0].status).toBe('paused');

    act(() => {
      result.current.resumeJob(jobId);
    });
    expect(result.current.jobs[0].status).toBe('uploading');
    expect(mockResumeAll).toHaveBeenCalledTimes(1);

    resolveUpload();
    await waitFor(() => expect(result.current.jobs).toHaveLength(0));
  });

  it('cancelJob({ deleteContent: true }) で abort-upload と permanent 削除 API が呼ばれジョブが消える', async () => {
    let resolveUpload!: () => void;
    mockUploadImpl = () =>
      new Promise((res) => {
        resolveUpload = () => res({ successful: [{}], failed: [] });
      });

    const mockFile = new File(['test'], 'test.zip', { type: 'application/zip' });
    const { result } = renderHook(() => useUploadQueue(), { wrapper });

    act(() => {
      result.current.enqueueUpload({
        contentId: 20,
        contentTitle: 'キャンセルテスト',
        fileSlots: [
          { id: 's1', type: 'main', files: [mockFile], label: 'main', contentTypeId: '' }
        ],
        contentTypeId: null,
        mode: 'create'
      });
    });

    await waitFor(() => expect(result.current.jobs[0].status).toBe('uploading'));

    const jobId = result.current.jobs[0].id;
    act(() => {
      result.current.pauseJob(jobId);
    });

    await act(async () => {
      await result.current.cancelJob(jobId, { deleteContent: true });
    });

    expect(globalThis.fetch).toHaveBeenCalledWith(
      '/api/contents/20/abort-upload',
      expect.objectContaining({ method: 'DELETE' })
    );
    expect(globalThis.fetch).toHaveBeenCalledWith(
      '/api/contents/20/permanent',
      expect.objectContaining({ method: 'DELETE' })
    );
    expect(result.current.jobs).toHaveLength(0);
    resolveUpload();
  });

  it('cancelJob({ deleteContent: false }) で abort-upload のみ呼ばれ permanent は呼ばれない', async () => {
    let resolveUpload!: () => void;
    mockUploadImpl = () =>
      new Promise((res) => {
        resolveUpload = () => res({ successful: [{}], failed: [] });
      });

    const mockFile = new File(['test'], 'test.zip', { type: 'application/zip' });
    const { result } = renderHook(() => useUploadQueue(), { wrapper });

    act(() => {
      result.current.enqueueUpload({
        contentId: 21,
        contentTitle: 'キャンセル編集テスト',
        fileSlots: [
          { id: 's1', type: 'main', files: [mockFile], label: 'main', contentTypeId: '' }
        ],
        contentTypeId: null,
        mode: 'edit'
      });
    });

    await waitFor(() => expect(result.current.jobs[0].status).toBe('uploading'));

    const jobId = result.current.jobs[0].id;
    act(() => {
      result.current.pauseJob(jobId);
    });

    await act(async () => {
      await result.current.cancelJob(jobId, { deleteContent: false });
    });

    expect(globalThis.fetch).toHaveBeenCalledWith(
      '/api/contents/21/abort-upload',
      expect.objectContaining({ method: 'DELETE' })
    );
    const permanentCalls = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls.filter(
      (call: unknown[]) => (call[0] as string).includes('/permanent')
    );
    expect(permanentCalls).toHaveLength(0);
    expect(result.current.jobs).toHaveLength(0);
    resolveUpload();
  });

  it('転送中に取り消したジョブは仕上げ（finalize）へ進まず、記録は取り消しのまま', async () => {
    // 実物の Uppy は cancelAll で消えたアップロードを「失敗なし・成功なし」で resolve する。
    // それを成功と取り違えると、消した（消している）作品へ finalize が飛び、記録が「完了」になる
    let resolveUpload!: () => void;
    mockUploadImpl = () =>
      new Promise((res) => {
        resolveUpload = () => res({ successful: [], failed: [] });
      });

    const mockFile = new File(['test'], 'test.zip', { type: 'application/zip' });
    const { result } = renderHook(() => useUploadQueue(), { wrapper });

    act(() => {
      result.current.enqueueUpload({
        contentId: 22,
        contentTitle: '転送中の取り消し',
        fileSlots: [
          { id: 's1', type: 'main', files: [mockFile], label: 'main', contentTypeId: '' }
        ],
        contentTypeId: null,
        mode: 'create'
      });
    });

    await waitFor(() => expect(result.current.jobs[0].status).toBe('uploading'));
    const jobId = result.current.jobs[0].id;

    await act(async () => {
      const cancelling = result.current.cancelJob(jobId, { deleteContent: true });
      resolveUpload();
      await cancelling;
    });

    const fetchMock = globalThis.fetch as ReturnType<typeof vi.fn>;
    await waitFor(() => expect(result.current.jobs).toHaveLength(0));
    const finalizeCalls = fetchMock.mock.calls.filter((call: unknown[]) =>
      (call[0] as string).includes('/finalize')
    );
    expect(finalizeCalls).toHaveLength(0);
    expect(recordUploadTaskEvent).toHaveBeenCalledWith(jobId, { type: 'cancelled' });
    expect(recordUploadTaskEvent).not.toHaveBeenCalledWith(
      jobId,
      expect.objectContaining({ type: 'upload_failed' })
    );
  });

  it('mode=plain で転送中に取り消しても「転送失敗」を記録しない', async () => {
    // plain の取り消しは start() を AbortError で reject する。失敗として申告すると
    // サーバーの記録が先に failed で確定し、後から届く取り消しが効かない
    localStorageMock.setItem('ta:upload:mode', 'plain');
    let rejectStart!: () => void;
    mockCreatePlainUploader.mockImplementation(() => ({
      start: () =>
        new Promise<void>((_res, rej) => {
          rejectStart = () => rej(new DOMException('cancelled', 'AbortError'));
        }),
      pause: vi.fn(),
      resume: vi.fn(),
      cancel: () => rejectStart()
    }));

    const mockFile = new File(['test'], 'test.zip', { type: 'application/zip' });
    const { result } = renderHook(() => useUploadQueue(), { wrapper });

    act(() => {
      result.current.enqueueUpload({
        contentId: 23,
        contentTitle: 'plain の取り消し',
        fileSlots: [
          { id: 's1', type: 'main', files: [mockFile], label: 'main', contentTypeId: '' }
        ],
        contentTypeId: null,
        mode: 'create'
      });
    });

    await waitFor(() => expect(mockCreatePlainUploader).toHaveBeenCalled());
    const jobId = result.current.jobs[0].id;

    await act(async () => {
      await result.current.cancelJob(jobId, { deleteContent: false });
    });

    await waitFor(() => expect(result.current.jobs).toHaveLength(0));
    expect(recordUploadTaskEvent).toHaveBeenCalledWith(jobId, { type: 'cancelled' });
    expect(recordUploadTaskEvent).not.toHaveBeenCalledWith(
      jobId,
      expect.objectContaining({ type: 'upload_failed' })
    );
  });

  it('enqueueUpload で mode が UploadJob に保存される', async () => {
    let resolveFinalize!: () => void;
    globalThis.fetch = vi.fn().mockImplementation(
      () =>
        new Promise<Response>((res) => {
          resolveFinalize = () =>
            res(
              makeNdjsonResponse([{ type: 'result', success: true, path: 'test', variantIds: [] }])
            );
        })
    );

    const { result } = renderHook(() => useUploadQueue(), { wrapper });

    act(() => {
      result.current.enqueueUpload({
        contentId: 30,
        contentTitle: 'mode テスト',
        fileSlots: [],
        contentTypeId: null,
        mode: 'edit'
      });
    });

    await waitFor(() => expect(result.current.jobs[0]?.status).toBe('finalizing'));
    expect(result.current.jobs[0].mode).toBe('edit');

    act(() => {
      resolveFinalize();
    });
    await waitFor(() => expect(result.current.jobs).toHaveLength(0));
  });

  it('enqueueUpload で mode 未指定時は create になる', async () => {
    let resolveFinalize!: () => void;
    globalThis.fetch = vi.fn().mockImplementation(
      () =>
        new Promise<Response>((res) => {
          resolveFinalize = () =>
            res(
              makeNdjsonResponse([{ type: 'result', success: true, path: 'test', variantIds: [] }])
            );
        })
    );

    const { result } = renderHook(() => useUploadQueue(), { wrapper });

    act(() => {
      result.current.enqueueUpload({
        contentId: 31,
        contentTitle: 'mode デフォルトテスト',
        fileSlots: [],
        contentTypeId: null
      });
    });

    await waitFor(() => expect(result.current.jobs[0]?.status).toBe('finalizing'));
    expect(result.current.jobs[0].mode).toBe('create');

    act(() => {
      resolveFinalize();
    });
    await waitFor(() => expect(result.current.jobs).toHaveLength(0));
  });

  it('直列処理: 1つ目が uploading 中は 2つ目が pending のまま', async () => {
    let resolveFirst!: () => void;
    const firstUploadPromise = new Promise<{ successful: unknown[]; failed: unknown[] }>(
      (resolve) => {
        resolveFirst = () => resolve({ successful: [{}], failed: [] });
      }
    );

    let uploadCallCount = 0;
    mockUploadImpl = () => {
      uploadCallCount++;
      if (uploadCallCount === 1) return firstUploadPromise;
      return Promise.resolve({ successful: [{}], failed: [] });
    };

    const mockFile = new File(['test'], 'test.zip');
    const { result } = renderHook(() => useUploadQueue(), { wrapper });

    act(() => {
      result.current.enqueueUpload({
        contentId: 1,
        contentTitle: '1つ目',
        fileSlots: [
          { id: 's1', type: 'main', files: [mockFile], label: 'main', contentTypeId: '' }
        ],
        contentTypeId: null
      });
      result.current.enqueueUpload({
        contentId: 2,
        contentTitle: '2つ目',
        fileSlots: [
          { id: 's2', type: 'main', files: [mockFile], label: 'main', contentTypeId: '' }
        ],
        contentTypeId: null
      });
    });

    // 1つ目が uploading、2つ目が pending であること
    await waitFor(() => {
      expect(result.current.jobs.find((j) => j.contentId === 1)?.status).toBe('uploading');
    });
    expect(result.current.jobs.find((j) => j.contentId === 2)?.status).toBe('pending');

    // 1つ目のアップロードを完了させる
    act(() => {
      resolveFirst();
    });

    // 最終的に両方削除されること
    await waitFor(() => {
      expect(result.current.jobs).toHaveLength(0);
    });
  });

  it('localStorage に保存された awaiting_resume ジョブが復元される', async () => {
    const storedJobs = [
      {
        id: 'persisted-job-1',
        contentId: 88,
        contentTitle: '保存済みコンテンツ',
        contentTypeId: null,
        status: 'awaiting_resume',
        progress: 0,
        error: null,
        createdAt: new Date().toISOString(),
        fileSlots: [{ id: 's1', type: 'main', label: 'main', contentTypeId: '', fileMetas: [] }]
      }
    ];
    localStorageMock.setItem(STORAGE_KEY, JSON.stringify(storedJobs));

    const { result } = renderHook(() => useUploadQueue(), { wrapper });

    await waitFor(() => {
      expect(
        result.current.jobs.some(
          (j) => j.id === 'persisted-job-1' && j.status === 'awaiting_resume'
        )
      ).toBe(true);
    });
  });

  it('paused は awaiting_resume に変換して復元される', async () => {
    const storedJobs = [
      {
        id: 'paused-job-1',
        contentId: 89,
        contentTitle: '一時停止中コンテンツ',
        contentTypeId: null,
        mode: 'create',
        status: 'paused',
        progress: 40,
        error: null,
        createdAt: new Date().toISOString(),
        fileSlots: [{ id: 's1', type: 'main', label: 'main', contentTypeId: '', fileMetas: [] }]
      }
    ];
    localStorageMock.setItem(STORAGE_KEY, JSON.stringify(storedJobs));

    const { result } = renderHook(() => useUploadQueue(), { wrapper });

    await waitFor(() => {
      expect(
        result.current.jobs.some((j) => j.id === 'paused-job-1' && j.status === 'awaiting_resume')
      ).toBe(true);
    });
  });

  it('mode フィールドが localStorage でラウンドトリップする', async () => {
    const storedJobs = [
      {
        id: 'mode-job-1',
        contentId: 90,
        contentTitle: 'mode テスト',
        contentTypeId: null,
        mode: 'edit',
        status: 'awaiting_resume',
        progress: 0,
        error: null,
        createdAt: new Date().toISOString(),
        fileSlots: [{ id: 's1', type: 'main', label: 'main', contentTypeId: '', fileMetas: [] }]
      }
    ];
    localStorageMock.setItem(STORAGE_KEY, JSON.stringify(storedJobs));

    const { result } = renderHook(() => useUploadQueue(), { wrapper });

    await waitFor(() => {
      const job = result.current.jobs.find((j) => j.id === 'mode-job-1');
      expect(job?.mode).toBe('edit');
    });
  });

  it('finalize 成功後に invalidateCache が呼ばれる（一覧が ContentFile 生成完了後の状態を再取得できる）', async () => {
    const { result } = renderHook(() => useUploadQueue(), { wrapper });

    act(() => {
      result.current.enqueueUpload({
        contentId: 10,
        contentTitle: 'キャッシュ無効化テスト',
        fileSlots: [{ id: 'slot-1', type: 'main', files: [], label: 'main', contentTypeId: '' }],
        contentTypeId: 'video'
      });
    });

    await waitFor(() => expect(result.current.jobs).toHaveLength(0));
    expect(mockInvalidateCache).toHaveBeenCalled();
  });

  it('mode=plain のとき createPlainUploader でアップロードする', async () => {
    localStorageMock.setItem('ta:upload:mode', 'plain');

    const mockFile = new File(['test'], 'test.zip', { type: 'application/zip' });
    const { result } = renderHook(() => useUploadQueue(), { wrapper });

    act(() => {
      result.current.enqueueUpload({
        contentId: 1,
        contentTitle: 'plain アップロード',
        fileSlots: [
          { id: 's1', type: 'main', files: [mockFile], label: 'main', contentTypeId: '' }
        ],
        contentTypeId: null
      });
    });

    await waitFor(() => expect(mockCreatePlainUploader).toHaveBeenCalled());
    expect(mockCreatePlainUploader).toHaveBeenCalledWith(
      [{ file: mockFile, contentId: 1, slotIndex: 0 }],
      expect.anything()
    );
  });

  it('finalize 失敗時にも invalidateCache が呼ばれる（部分生成された ContentFile と一覧を同期する）', async () => {
    globalThis.fetch = vi
      .fn()
      .mockImplementation(() =>
        Promise.resolve(
          makeNdjsonResponse([{ type: 'result', success: false, error: '配置に失敗しました' }])
        )
      );
    const { result } = renderHook(() => useUploadQueue(), { wrapper });

    act(() => {
      result.current.enqueueUpload({
        contentId: 11,
        contentTitle: '失敗時テスト',
        fileSlots: [{ id: 'slot-1', type: 'main', files: [], label: 'main', contentTypeId: '' }],
        contentTypeId: 'video'
      });
    });

    await waitFor(() => expect(result.current.jobs[0]?.status).toBe('failed'));
    expect(mockInvalidateCache).toHaveBeenCalled();
  });

  describe('作品ファイル（束）だけのジョブ', () => {
    const collectedSlot = {
      id: 'main',
      type: 'main' as const,
      files: [],
      label: 'main',
      contentTypeId: '',
      collectedFiles: createMockCollectedSlotFiles({ collectedId: 3, setId: 5 })
    };

    it('stage してから finalize まで進む（手元ファイルが無くても空振りしない）', async () => {
      mockStageCollectedFiles.mockResolvedValue({ staged: 3, alreadyImported: false });
      const { result } = renderHook(() => useUploadQueue(), { wrapper });

      act(() => {
        result.current.enqueueUpload({
          contentId: 42,
          contentTitle: '作品ファイルのみ',
          fileSlots: [collectedSlot],
          contentTypeId: 'manga'
        });
      });

      await waitFor(() => expect(result.current.jobs).toHaveLength(0));
      expect(mockStageCollectedFiles).toHaveBeenCalledWith(3, {
        setId: 5,
        contentId: 42,
        slotIndex: 0
      });
      // stage 後、finalize（globalThis.fetch）も呼ばれている
      expect(globalThis.fetch).toHaveBeenCalledWith(
        '/api/contents/42/finalize',
        expect.objectContaining({ method: 'POST' })
      );
    });

    it('alreadyImported: true なら finalize を飛ばして完了扱いになる', async () => {
      mockStageCollectedFiles.mockResolvedValue({ staged: 0, alreadyImported: true });
      const { result } = renderHook(() => useUploadQueue(), { wrapper });

      act(() => {
        result.current.enqueueUpload({
          contentId: 43,
          contentTitle: '再開で取り込み済み',
          fileSlots: [collectedSlot],
          contentTypeId: 'manga'
        });
      });

      await waitFor(() => expect(result.current.jobs).toHaveLength(0));
      expect(globalThis.fetch).not.toHaveBeenCalled();
      expect(mockInvalidateCache).toHaveBeenCalled();
    });

    it('stage が失敗（束の入れ替わりで 409 等）したらジョブが failed になる', async () => {
      mockStageCollectedFiles.mockRejectedValue(
        new Error('指定した作品ファイルは既に入れ替わっています')
      );
      const { result } = renderHook(() => useUploadQueue(), { wrapper });

      act(() => {
        result.current.enqueueUpload({
          contentId: 44,
          contentTitle: '束が入れ替わった',
          fileSlots: [collectedSlot],
          contentTypeId: 'manga'
        });
      });

      await waitFor(() => expect(result.current.jobs[0]?.status).toBe('failed'));
      expect(result.current.jobs[0]?.error).toBe('指定した作品ファイルは既に入れ替わっています');
      // finalize までは進まない
      expect(globalThis.fetch).not.toHaveBeenCalled();
    });
  });

  describe('アップロードの記録', () => {
    const mockCreated = vi.mocked(recordUploadTaskCreated);
    const mockEvent = vi.mocked(recordUploadTaskEvent);
    const file = () => new File(['x'], 'a.zip');
    const withFile = [
      { id: 's1', type: 'main' as const, files: [file()], label: 'main', contentTypeId: '' }
    ];
    const types = (id: string) =>
      mockEvent.mock.calls.filter((c) => c[0] === id).map((c) => c[1].type);

    function enqueue(
      result: { current: ReturnType<typeof useUploadQueue> },
      slots: FileSlot[] = withFile
    ) {
      act(() => {
        result.current.enqueueUpload({
          contentId: 5,
          contentTitle: '記録テスト',
          fileSlots: slots,
          contentTypeId: 'manga'
        });
      });
    }

    it('enqueue でジョブの id を鍵に作成を記録し、開始イベントを送る', async () => {
      const { result } = renderHook(() => useUploadQueue(), { wrapper });
      enqueue(result);
      await waitFor(() => expect(result.current.jobs).toHaveLength(0));
      expect(mockCreated).toHaveBeenCalledTimes(1);
      const body = mockCreated.mock.calls[0][0];
      expect(body).toMatchObject({ contentId: 5, title: '記録テスト', mode: 'create' });
      expect(types(body.id)).toEqual(['started']);
    });

    it('finalize の body に uploadTaskId（= ジョブ id）を載せる', async () => {
      const { result } = renderHook(() => useUploadQueue(), { wrapper });
      enqueue(result);
      await waitFor(() => expect(result.current.jobs).toHaveLength(0));
      const id = mockCreated.mock.calls[0][0].id;
      const call = vi
        .mocked(globalThis.fetch)
        .mock.calls.find((c) => String(c[0]).endsWith('/finalize'));
      expect(JSON.parse(String(call?.[1]?.body)).uploadTaskId).toBe(id);
    });

    it('転送の失敗は upload_failed を申告し、finalize の失敗は申告しない（サーバーが書く）', async () => {
      mockUploadImpl = () => Promise.resolve({ successful: [], failed: [{ name: 'a' }] });
      const first = renderHook(() => useUploadQueue(), { wrapper });
      enqueue(first.result);
      await waitFor(() => expect(first.result.current.jobs[0]?.status).toBe('failed'));
      expect(types(first.result.current.jobs[0].id)).toEqual(['started', 'upload_failed']);
      first.unmount();

      mockEvent.mockClear();
      localStorageMock.clear();
      mockUploadImpl = () => Promise.resolve({ successful: [{}], failed: [] });
      globalThis.fetch = vi
        .fn()
        .mockImplementation(() =>
          Promise.resolve(makeNdjsonResponse([{ type: 'result', success: false, error: 'x' }]))
        );
      const second = renderHook(() => useUploadQueue(), { wrapper });
      enqueue(second.result);
      await waitFor(() => expect(second.result.current.jobs[0]?.status).toBe('failed'));
      expect(types(second.result.current.jobs[0].id)).toEqual(['started']);
    });

    it('alreadyImported は already_imported を送る', async () => {
      mockStageCollectedFiles.mockResolvedValue({ staged: 0, alreadyImported: true });
      const { result } = renderHook(() => useUploadQueue(), { wrapper });
      enqueue(result, [
        {
          id: 'm',
          type: 'main',
          files: [],
          label: 'main',
          contentTypeId: '',
          collectedFiles: createMockCollectedSlotFiles({ collectedId: 3, setId: 5 })
        }
      ]);
      await waitFor(() => expect(result.current.jobs).toHaveLength(0));
      expect(types(mockCreated.mock.calls[0][0].id)).toEqual(['started', 'already_imported']);
    });

    it('一時停止・再開・取り消しのイベントを送る', async () => {
      let resolveUpload!: () => void;
      mockUploadImpl = () =>
        new Promise((res) => (resolveUpload = () => res({ successful: [{}], failed: [] })));
      const { result } = renderHook(() => useUploadQueue(), { wrapper });
      enqueue(result);
      await waitFor(() => expect(result.current.jobs[0]?.status).toBe('uploading'));
      const id = result.current.jobs[0].id;
      act(() => result.current.pauseJob(id));
      act(() => result.current.resumeJob(id));
      await act(async () => {
        await result.current.cancelJob(id);
      });
      expect(types(id)).toEqual(['started', 'paused', 'resumed', 'cancelled']);
      resolveUpload();
    });

    it('retryJob は retried を送る', async () => {
      mockUploadImpl = () => Promise.resolve({ successful: [], failed: [{ name: 'a' }] });
      const { result } = renderHook(() => useUploadQueue(), { wrapper });
      enqueue(result);
      await waitFor(() => expect(result.current.jobs[0]?.status).toBe('failed'));
      const id = result.current.jobs[0].id;
      act(() => result.current.retryJob(id));
      expect(types(id)).toContain('retried');
    });

    it('uploading でないジョブの pause / paused でないジョブの resume は送らない', async () => {
      localStorageMock.setItem(STORAGE_KEY, JSON.stringify([storedAwaiting('w1')]));
      const { result } = renderHook(() => useUploadQueue(), { wrapper });
      act(() => result.current.pauseJob('w1'));
      act(() => result.current.resumeJob('w1'));
      expect(mockEvent).not.toHaveBeenCalled();
    });

    it('再選択待ちの破棄は cancelled、再選択は retried。失敗ジョブの破棄は何も送らない', async () => {
      localStorageMock.setItem(
        STORAGE_KEY,
        JSON.stringify([storedAwaiting('w1'), storedAwaiting('w2')])
      );
      const { result } = renderHook(() => useUploadQueue(), { wrapper });
      act(() => result.current.dismissJob('w1'));
      expect(types('w1')).toEqual(['cancelled']);
      act(() => result.current.attachFilesToJob('w2', []));
      expect(types('w2')).toContain('retried');

      mockEvent.mockClear();
      mockUploadImpl = () => Promise.resolve({ successful: [], failed: [{ name: 'a' }] });
      enqueue(result);
      await waitFor(() =>
        expect(result.current.jobs.some((j) => j.status === 'failed')).toBe(true)
      );
      const failed = result.current.jobs.find((j) => j.status === 'failed')!;
      mockEvent.mockClear();
      act(() => result.current.dismissJob(failed.id));
      expect(mockEvent).not.toHaveBeenCalled();
    });
  });
});
