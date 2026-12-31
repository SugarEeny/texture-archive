import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../apiFetch', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../apiFetch')>();
  return { ...actual, apiFetch: vi.fn() };
});

import { apiFetch } from '../apiFetch';
import { folderImportApi, folderImportSampleUrl } from './folderImportApi';

const mockApiFetch = vi.mocked(apiFetch);
const okJson = (body: unknown): Response =>
  ({ ok: true, status: 200, json: () => Promise.resolve(body) }) as Response;
const errJson = (status: number, body: unknown): Response =>
  ({ ok: false, status, json: () => Promise.resolve(body) }) as Response;
const lastCall = () => {
  const [url, init] = mockApiFetch.mock.calls.at(-1)!;
  const { method, body } = (init ?? {}) as RequestInit;
  return { url: String(url), method, body: body ? JSON.parse(String(body)) : undefined };
};

beforeEach(() => {
  mockApiFetch.mockReset();
});

describe('folderImportApi の読み取り', () => {
  it('一覧は、指定した条件だけをクエリに載せる', async () => {
    mockApiFetch.mockResolvedValue(okJson({ items: [] }));
    await folderImportApi.getFolderImportItems({ kind: 'similar', q: '星 & 月', page: 2 });
    expect(lastCall()).toEqual({
      url: '/api/folder-import/items?kind=similar&q=%E6%98%9F+%26+%E6%9C%88&page=2',
      method: undefined,
      body: undefined
    });
    await folderImportApi.getFolderImportItems({
      kind: 'all',
      q: '',
      scanId: 3,
      sort: 'target',
      page: 1
    });
    expect(lastCall().url).toBe('/api/folder-import/items?kind=all&scanId=3&sort=target&page=1');
  });

  it('包みを外して中身を返す', async () => {
    mockApiFetch.mockResolvedValue(okJson({ folders: [{ name: '購入' }] }));
    expect(await folderImportApi.getFolderImportFolders('まとめ/a')).toEqual([{ name: '購入' }]);
    expect(lastCall().url).toBe(
      `/api/folder-import/folders?path=${encodeURIComponent('まとめ/a')}`
    );
    mockApiFetch.mockResolvedValue(okJson({ run: null }));
    expect(await folderImportApi.getLatestFolderImportRun()).toBeNull();
  });

  it('失敗はサーバーの文言を引き継ぐ', async () => {
    mockApiFetch.mockResolvedValue(errJson(409, { error: '移行元のフォルダがつながっていません' }));
    await expect(folderImportApi.getFolderImportItem(1)).rejects.toMatchObject({
      status: 409,
      message: '移行元のフォルダがつながっていません'
    });
  });

  it('見本画像の URL', () => {
    expect(folderImportSampleUrl(5, 2)).toBe('/api/folder-import/items/5/samples/2');
  });
});

describe('folderImportApi の決定', () => {
  it('ID を 1,000 件ずつに分けて送り、変わった件数を合計する', async () => {
    mockApiFetch.mockImplementation(async () => okJson({ changed: 10 }));
    const ids = Array.from({ length: 2001 }, (_, i) => i + 1);
    expect(await folderImportApi.decideFolderImportItems(ids, 'skip')).toBe(30);
    expect(mockApiFetch).toHaveBeenCalledTimes(3);
    expect(lastCall()).toEqual({
      url: '/api/folder-import/items/decide',
      method: 'POST',
      body: { ids: [2001], decision: 'skip' }
    });
  });

  it('相手を決めると、変わった後の行を返す', async () => {
    mockApiFetch.mockResolvedValue(okJson({ item: { id: 7 } }));
    const ref = { contentId: null, collectedId: 9 };
    expect(await folderImportApi.chooseFolderImportTarget(7, ref)).toEqual({ id: 7 });
    expect(lastCall()).toEqual({
      url: '/api/folder-import/items/7/target',
      method: 'POST',
      body: ref
    });
  });
});

describe('folderImportApi の実行', () => {
  it('開始は、確認画面で見ていた件数を送る', async () => {
    mockApiFetch.mockResolvedValue(okJson({ task: { id: 'folder-import' } }));
    expect(await folderImportApi.startFolderImportRun(12)).toEqual({ id: 'folder-import' });
    expect(lastCall()).toEqual({
      url: '/api/folder-import/runs',
      method: 'POST',
      body: { expectedCount: 12 }
    });
  });

  it('元ファイルの削除は、選んだフォルダと、画面で見ていた件数と、比べ方を送る', async () => {
    mockApiFetch.mockResolvedValue(okJson({ task: { id: 'folder-import' } }));
    await folderImportApi.startSourceCleanup([1, 2], 30, 'size');
    expect(lastCall()).toEqual({
      url: '/api/folder-import/source-cleanup',
      method: 'POST',
      body: { scanIds: [1, 2], expectedCount: 30, compare: 'size' }
    });
  });
});
