import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { UploadJob } from './UploadQueueContext';
import { createMockCollectedSlotFiles } from '../test-utils/mockFileSlot';

// jsdom の localStorage はメソッドが不完全なため、テスト用に完全な実装を注入する
const makeLocalStorageMock = () => {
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
    },
    get length() {
      return Object.keys(store).length;
    },
    key: (i: number) => Object.keys(store)[i] ?? null
  };
};
const localStorageMock = makeLocalStorageMock();
vi.stubGlobal('localStorage', localStorageMock);
import {
  serializeJobs,
  loadPersistedJobs,
  savePersistedJobs,
  STORAGE_KEY
} from './uploadQueuePersistence';

const MOCK_SLOT = {
  id: 'slot-1',
  type: 'main' as const,
  label: 'main',
  contentTypeId: 'manga',
  fileMetas: [{ name: 'test.zip', size: 1000, lastModified: 1000000, type: 'application/zip' }]
};

function makeJob(overrides: Partial<UploadJob> = {}): UploadJob {
  return {
    id: 'job-1',
    contentId: 42,
    contentTitle: 'テスト',
    fileSlots: [
      {
        id: 'slot-1',
        type: 'main',
        files: [new File(['x'], 'test.zip', { type: 'application/zip' })],
        label: 'main',
        contentTypeId: 'manga'
      }
    ],
    contentTypeId: 'manga',
    mode: 'create',
    status: 'uploading',
    progress: 50,
    error: null,
    createdAt: new Date('2026-01-01T00:00:00Z'),
    ...overrides
  };
}

describe('serializeJobs', () => {
  it('File オブジェクトを除き fileMetas にメタデータを保持する', () => {
    const jobs = [makeJob()];
    const result = serializeJobs(jobs);

    expect(result).toHaveLength(1);
    expect(result[0].fileSlots[0].fileMetas).toEqual([
      { name: 'test.zip', size: 1, lastModified: expect.any(Number), type: 'application/zip' }
    ]);
    expect(result[0].fileSlots[0]).not.toHaveProperty('files');
  });

  it('createdAt を ISO 文字列に変換する', () => {
    const jobs = [makeJob()];
    const result = serializeJobs(jobs);

    expect(result[0].createdAt).toBe('2026-01-01T00:00:00.000Z');
  });

  it('複数スロット・ファイルのメタデータを保持する', () => {
    const file1 = new File(['abc'], 'a.mp4', { type: 'video/mp4' });
    const file2 = new File(['de'], 'b.mp4', { type: 'video/mp4' });
    const jobs = [
      makeJob({
        fileSlots: [
          { id: 's1', type: 'main', files: [file1], label: 'main', contentTypeId: 'video' },
          { id: 's2', type: 'variant', files: [file2], label: 'v1', contentTypeId: 'video' }
        ]
      })
    ];
    const result = serializeJobs(jobs);

    expect(result[0].fileSlots).toHaveLength(2);
    expect(result[0].fileSlots[0].fileMetas[0].name).toBe('a.mp4');
    expect(result[0].fileSlots[1].fileMetas[0].name).toBe('b.mp4');
  });

  it('collectedFiles をそのまま保持する（全フィールド JSON 化可能値のため変換不要）', () => {
    const collectedFiles = createMockCollectedSlotFiles();
    const jobs = [
      makeJob({
        fileSlots: [
          { id: 'main', type: 'main', files: [], label: 'main', contentTypeId: '', collectedFiles }
        ]
      })
    ];
    const result = serializeJobs(jobs);

    expect(result[0].fileSlots[0].collectedFiles).toEqual(collectedFiles);
  });

  it('collectedFiles が無いスロットでは undefined のまま', () => {
    const jobs = [makeJob()];
    const result = serializeJobs(jobs);

    expect(result[0].fileSlots[0].collectedFiles).toBeUndefined();
  });
});

describe('loadPersistedJobs', () => {
  beforeEach(() => {
    localStorageMock.clear();
  });

  it('localStorage が空なら空配列を返す', () => {
    expect(loadPersistedJobs()).toEqual([]);
  });

  it('不正な JSON でも空配列を返す', () => {
    localStorage.setItem(STORAGE_KEY, 'invalid json{{{');
    expect(loadPersistedJobs()).toEqual([]);
  });

  it('uploading/pending/finalizing は awaiting_resume に変換する', () => {
    const serialized = [
      {
        ...makeJob({ status: 'uploading' }),
        createdAt: '2026-01-01T00:00:00.000Z',
        fileSlots: [MOCK_SLOT]
      },
      {
        ...makeJob({ id: 'j2', status: 'pending' }),
        createdAt: '2026-01-01T00:00:00.000Z',
        fileSlots: [MOCK_SLOT]
      },
      {
        ...makeJob({ id: 'j3', status: 'finalizing' }),
        createdAt: '2026-01-01T00:00:00.000Z',
        fileSlots: [MOCK_SLOT]
      }
    ];
    localStorage.setItem(STORAGE_KEY, JSON.stringify(serialized));

    const result = loadPersistedJobs();

    expect(result).toHaveLength(3);
    result.forEach((j) => expect(j.status).toBe('awaiting_resume'));
  });

  it('paused も awaiting_resume に変換する', () => {
    const serialized = [
      {
        ...makeJob({ status: 'paused' }),
        createdAt: '2026-01-01T00:00:00.000Z',
        fileSlots: [MOCK_SLOT]
      }
    ];
    localStorage.setItem(STORAGE_KEY, JSON.stringify(serialized));

    const result = loadPersistedJobs();

    expect(result[0].status).toBe('awaiting_resume');
  });

  it('mode フィールドが round-trip で保持される', () => {
    const serialized = [
      {
        ...makeJob({ status: 'failed', mode: 'edit' }),
        createdAt: '2026-01-01T00:00:00.000Z',
        fileSlots: [MOCK_SLOT]
      }
    ];
    localStorage.setItem(STORAGE_KEY, JSON.stringify(serialized));

    const result = loadPersistedJobs();

    expect(result[0].mode).toBe('edit');
  });

  it('failed はそのまま復元する', () => {
    const serialized = [
      {
        ...makeJob({ status: 'failed', error: 'timeout' }),
        createdAt: '2026-01-01T00:00:00.000Z',
        fileSlots: [MOCK_SLOT]
      }
    ];
    localStorage.setItem(STORAGE_KEY, JSON.stringify(serialized));

    const result = loadPersistedJobs();

    expect(result[0].status).toBe('failed');
    expect(result[0].error).toBe('timeout');
  });

  it('createdAt を Date オブジェクトに変換する', () => {
    const serialized = [
      {
        ...makeJob({ status: 'failed' }),
        createdAt: '2026-01-01T00:00:00.000Z',
        fileSlots: [MOCK_SLOT]
      }
    ];
    localStorage.setItem(STORAGE_KEY, JSON.stringify(serialized));

    const result = loadPersistedJobs();

    expect(result[0].createdAt).toBeInstanceOf(Date);
  });

  it('復元されたジョブの fileSlots は files が空配列になる', () => {
    const serialized = [
      {
        ...makeJob({ status: 'failed' }),
        createdAt: '2026-01-01T00:00:00.000Z',
        fileSlots: [MOCK_SLOT]
      }
    ];
    localStorage.setItem(STORAGE_KEY, JSON.stringify(serialized));

    const result = loadPersistedJobs();

    expect(result[0].fileSlots[0].files).toEqual([]);
  });

  it('collectedFiles を復元する（files は空配列でも作品ファイルは中身あり扱いのまま）', () => {
    const collectedFiles = createMockCollectedSlotFiles();
    const serialized = [
      {
        ...makeJob({ status: 'failed' }),
        createdAt: '2026-01-01T00:00:00.000Z',
        fileSlots: [{ ...MOCK_SLOT, fileMetas: [], collectedFiles }]
      }
    ];
    localStorage.setItem(STORAGE_KEY, JSON.stringify(serialized));

    const result = loadPersistedJobs();

    expect(result[0].fileSlots[0].collectedFiles).toEqual(collectedFiles);
  });
});

describe('savePersistedJobs', () => {
  beforeEach(() => {
    localStorageMock.clear();
  });

  it('jobs をシリアライズして localStorage に保存する', () => {
    const jobs = [makeJob({ status: 'uploading' })];
    savePersistedJobs(jobs);

    const raw = localStorage.getItem(STORAGE_KEY);
    expect(raw).not.toBeNull();
    const parsed = JSON.parse(raw!);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].id).toBe('job-1');
  });

  it('setItem が throw（quota 超過等）しても例外を投げない', () => {
    const spy = vi.spyOn(localStorageMock, 'setItem').mockImplementation(() => {
      throw new DOMException('QuotaExceededError');
    });
    try {
      const jobs = [makeJob({ status: 'uploading' })];
      expect(() => savePersistedJobs(jobs)).not.toThrow();
    } finally {
      spy.mockRestore();
    }
  });
});
