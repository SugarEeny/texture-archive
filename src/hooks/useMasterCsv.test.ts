import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

vi.mock('../services/api', () => ({
  api: {
    downloadMasterCsv: vi.fn(),
    previewMasterCsvImport: vi.fn(),
    applyMasterCsvImport: vi.fn()
  }
}));
vi.mock('../utils/triggerBlobDownload', () => ({ triggerBlobDownload: vi.fn() }));

import { api } from '../services/api';
import { triggerBlobDownload } from '../utils/triggerBlobDownload';
import { ApiError } from '../services/apiFetch';
import { useMasterCsv } from './useMasterCsv';
import type { MasterCsvPlanDto } from '../types/masterCsv';

const mockDownload = vi.mocked(api.downloadMasterCsv);
const mockPreview = vi.mocked(api.previewMasterCsvImport);
const mockApply = vi.mocked(api.applyMasterCsvImport);

function planOf(over: Partial<MasterCsvPlanDto> = {}): MasterCsvPlanDto {
  return {
    summary: { created: 0, updated: 1, unchanged: 0, untouched: 3 },
    diffs: [
      { line: 2, id: 1, label: 'SF', fields: [{ column: 'title', before: 'A', after: 'B' }] }
    ],
    diffTruncated: 0,
    changedColumnCounts: { title: 1 },
    errors: [],
    warnings: [],
    skipped: [],
    ignoredColumns: [],
    baseline: 'base-1',
    backupFile: null,
    ...over
  };
}

const fileA = new File(['id,title'], 'a.csv', { type: 'text/csv' });
const fileB = new File(['id,title'], 'b.csv', { type: 'text/csv' });

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
});

/** ファイルを選んで下見まで済ませた状態にする */
async function previewed(onImported?: () => void) {
  mockPreview.mockResolvedValue(planOf());
  const hook = renderHook(() => useMasterCsv('tags', onImported));
  act(() => hook.result.current.selectFile(fileA));
  await act(async () => {
    await hook.result.current.preview();
  });
  return hook;
}

describe('下見の関門', () => {
  it('下見の前は取り込めない', () => {
    const { result } = renderHook(() => useMasterCsv('tags'));
    expect(result.current.status).toBe('idle');
    expect(result.current.canApply).toBe(false);
  });

  it('下見が通れば取り込める', async () => {
    const { result } = await previewed();
    expect(result.current.status).toBe('previewed');
    expect(result.current.canApply).toBe(true);
  });

  it('エラーがあれば取り込めない', async () => {
    mockPreview.mockResolvedValue(planOf({ errors: [{ line: 2, column: 'id', message: 'だめ' }] }));
    const { result } = renderHook(() => useMasterCsv('tags'));
    act(() => result.current.selectFile(fileA));
    await act(async () => {
      await result.current.preview();
    });
    expect(result.current.canApply).toBe(false);
  });

  it('差分が 0 件なら取り込めない（押しても何も起きないボタンを出さない）', async () => {
    mockPreview.mockResolvedValue(planOf({ diffs: [], diffTruncated: 0 }));
    const { result } = renderHook(() => useMasterCsv('tags'));
    act(() => result.current.selectFile(fileA));
    await act(async () => {
      await result.current.preview();
    });
    expect(result.current.canApply).toBe(false);
  });

  it('丸められた差分しか無くても取り込める', async () => {
    mockPreview.mockResolvedValue(planOf({ diffs: [], diffTruncated: 5 }));
    const { result } = renderHook(() => useMasterCsv('tags'));
    act(() => result.current.selectFile(fileA));
    await act(async () => {
      await result.current.preview();
    });
    expect(result.current.canApply).toBe(true);
  });

  it('ファイルを選び直したら下見結果を捨てる', async () => {
    // 捨てないと「前のファイルの下見結果で新しいファイルを取り込む」ことになる
    const { result } = await previewed();
    act(() => result.current.selectFile(fileB));
    expect(result.current.plan).toBeNull();
    expect(result.current.canApply).toBe(false);
    expect(result.current.status).toBe('idle');
  });

  it('下見が失敗したら idle へ戻してエラーを出す', async () => {
    mockPreview.mockRejectedValue(new ApiError(400, 'UTF-8 の CSV ではありません'));
    const { result } = renderHook(() => useMasterCsv('tags'));
    act(() => result.current.selectFile(fileA));
    await act(async () => {
      await result.current.preview();
    });
    expect(result.current.status).toBe('idle');
    expect(result.current.error).toBe('UTF-8 の CSV ではありません');
  });
});

describe('取り込み', () => {
  it('下見が返した baseline をそのまま送る', async () => {
    const { result } = await previewed();
    mockApply.mockResolvedValue(planOf({ backupFile: 'ta-backup-20260901-120000.db' }));
    await act(async () => {
      await result.current.apply();
    });
    expect(mockApply).toHaveBeenCalledWith('tags', fileA, 'base-1', { backup: true });
    expect(result.current.status).toBe('applied');
    expect(result.current.plan?.backupFile).toBe('ta-backup-20260901-120000.db');
  });

  it('成功したときだけ再取得を呼ぶ', async () => {
    const onImported = vi.fn();
    const { result } = await previewed(onImported);
    mockApply.mockRejectedValueOnce(new ApiError(500, 'だめ'));
    await act(async () => {
      await result.current.apply();
    });
    expect(onImported).not.toHaveBeenCalled();

    mockApply.mockResolvedValue(planOf());
    await act(async () => {
      await result.current.apply();
    });
    await waitFor(() => expect(onImported).toHaveBeenCalledTimes(1));
  });

  it('409 は下見からやり直させる', async () => {
    const { result } = await previewed();
    mockApply.mockRejectedValue(new ApiError(409, '他の変更が入りました'));
    await act(async () => {
      await result.current.apply();
    });
    expect(result.current.status).toBe('idle');
    expect(result.current.plan).toBeNull();
    expect(result.current.error).toBe('他の変更が入りました');
  });

  it('409 以外の失敗では下見結果を保つ（直せば再実行できる）', async () => {
    const { result } = await previewed();
    mockApply.mockRejectedValue(new ApiError(500, 'バックアップに失敗しました'));
    await act(async () => {
      await result.current.apply();
    });
    expect(result.current.status).toBe('previewed');
    expect(result.current.plan).not.toBeNull();
  });

  it('バックアップを外すと backup:false で送る', async () => {
    const { result } = await previewed();
    act(() => result.current.setWithBackup(false));
    mockApply.mockResolvedValue(planOf());
    await act(async () => {
      await result.current.apply();
    });
    expect(mockApply).toHaveBeenCalledWith('tags', fileA, 'base-1', { backup: false });
  });
});

describe('書き出しの用途', () => {
  it('既定は Excel 用', () => {
    expect(renderHook(() => useMasterCsv('tags')).result.current.exportProfile).toBe('excel');
  });

  it('選んだ用途を覚える', () => {
    const first = renderHook(() => useMasterCsv('tags'));
    act(() => first.result.current.setExportProfile('plain'));
    expect(renderHook(() => useMasterCsv('tags')).result.current.exportProfile).toBe('plain');
  });

  it('壊れた保存値は既定へ倒す', () => {
    localStorage.setItem('masterCsv.exportProfile', 'xlsx');
    expect(renderHook(() => useMasterCsv('tags')).result.current.exportProfile).toBe('excel');
  });

  it('バックアップの選択は覚えない（安全網が黙って無効にならないように）', () => {
    const first = renderHook(() => useMasterCsv('tags'));
    act(() => first.result.current.setWithBackup(false));
    expect(renderHook(() => useMasterCsv('tags')).result.current.withBackup).toBe(true);
  });

  it('選んだ用途で書き出す', async () => {
    mockDownload.mockResolvedValue({ blob: new Blob(['x']), filename: 'ta-tags.csv' });
    const { result } = renderHook(() => useMasterCsv('tags'));
    act(() => result.current.setExportProfile('plain'));
    await act(async () => {
      await result.current.download();
    });
    expect(mockDownload).toHaveBeenCalledWith('tags', 'plain', undefined);
    expect(triggerBlobDownload).toHaveBeenCalled();
  });

  it('書き出しに失敗しても取得中のままにしない', async () => {
    mockDownload.mockRejectedValue(new Error('だめ'));
    const { result } = renderHook(() => useMasterCsv('tags'));
    await act(async () => {
      await result.current.download();
    });
    expect(result.current.downloading).toBe(false);
    expect(result.current.error).toBe('だめ');
  });
});
