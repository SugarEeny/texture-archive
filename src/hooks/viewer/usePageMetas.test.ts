import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { usePageMetas } from './usePageMetas';
import { resolvePageLabel } from './usePageMetas';

vi.mock('../../services/api', () => ({
  api: {
    getContentPageMetas: vi.fn()
  }
}));

import { api } from '../../services/api';
const mockGetMetas = vi.mocked(api.getContentPageMetas);

beforeEach(() => {
  vi.clearAllMocks();
});

describe('usePageMetas', () => {
  it('filePath/fileName が naturalSizes に加えて pageNames に格納される', async () => {
    mockGetMetas.mockResolvedValue({
      metas: [
        { page: 1, width: 800, height: 1200, filePath: '1.cbz', fileName: '001.jpg' },
        { page: 2, width: 800, height: 1200, filePath: '1.cbz', fileName: null }
      ]
    });

    const { result } = renderHook(() => usePageMetas(1));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.pageNames.get(1)).toEqual({ container: '1.cbz', entry: '001.jpg' });
    expect(result.current.pageNames.get(2)).toEqual({ container: '1.cbz', entry: null });
  });

  it('naturalSizes は従来通り width/height から生成される', async () => {
    mockGetMetas.mockResolvedValue({
      metas: [{ page: 1, width: 400, height: 600, filePath: null, fileName: null }]
    });

    const { result } = renderHook(() => usePageMetas(1));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.naturalSizes.get(1)).toEqual({ width: 400, height: 600 });
  });

  it('フェッチ失敗時は pageNames が空の Map', async () => {
    mockGetMetas.mockRejectedValue(new Error('Network error'));
    const { result } = renderHook(() => usePageMetas(1));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.pageNames.size).toBe(0);
  });
});

describe('resolvePageLabel', () => {
  it('entry あり → entry を返す', () => {
    expect(resolvePageLabel('001.jpg', '1.cbz')).toBe('001.jpg');
  });

  it('entry が null → container を返す', () => {
    expect(resolvePageLabel(null, 'page.png')).toBe('page.png');
  });

  it('両方 null → null を返す', () => {
    expect(resolvePageLabel(null, null)).toBeNull();
  });
});
