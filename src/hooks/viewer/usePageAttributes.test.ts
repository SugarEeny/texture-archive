import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { usePageAttributes } from './usePageAttributes';
import type { PageAttribute } from '../../types/pageAttribute';

const mockGet = vi.fn();
const mockUpdate = vi.fn();
const mockTake = vi.fn();

vi.mock('../../services/api', () => ({
  api: {
    getPageAttributes: (...args: unknown[]) => mockGet(...args),
    updatePageAttribute: (...args: unknown[]) => mockUpdate(...args)
  }
}));
vi.mock('../../utils/viewerPrefetch', () => ({
  takePageAttributes: (...args: unknown[]) => mockTake(...args)
}));

function attr(page: number, over: Partial<PageAttribute> = {}): PageAttribute {
  return { page, type: null, doublePage: null, bookmark: null, ...over };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockTake.mockReturnValue(null);
});

describe('usePageAttributes', () => {
  it('マウント時に取得して Map と list に持つ', async () => {
    mockGet.mockResolvedValue({ attributes: [attr(3, { type: 'FrontCover' }), attr(7)] });

    const { result } = renderHook(() => usePageAttributes(1));

    await waitFor(() => expect(result.current.byPage.size).toBe(2));
    expect(result.current.byPage.get(3)?.type).toBe('FrontCover');
    expect(result.current.list.map((a) => a.page)).toEqual([3, 7]);
    expect(mockGet).toHaveBeenCalledWith(1);
  });

  it('先行フェッチ済みの Promise があればそれを使い、API を呼び直さない', async () => {
    mockTake.mockReturnValue(Promise.resolve({ attributes: [attr(2)] }));

    const { result } = renderHook(() => usePageAttributes(1));

    await waitFor(() => expect(result.current.byPage.size).toBe(1));
    expect(mockGet).not.toHaveBeenCalled();
  });

  it('取得に失敗しても空のまま続行する', async () => {
    mockGet.mockRejectedValue(new Error('network'));

    const { result } = renderHook(() => usePageAttributes(1));

    await waitFor(() => expect(mockGet).toHaveBeenCalled());
    expect(result.current.byPage.size).toBe(0);
    expect(result.current.list).toEqual([]);
  });

  it('save は楽観的に反映し、応答で置き換える', async () => {
    mockGet.mockResolvedValue({ attributes: [] });
    let resolve: (v: PageAttribute) => void = () => {};
    mockUpdate.mockReturnValue(new Promise<PageAttribute>((r) => (resolve = r)));

    const { result } = renderHook(() => usePageAttributes(1));
    await waitFor(() => expect(mockGet).toHaveBeenCalled());

    act(() => {
      void result.current.save(5, { doublePage: true });
    });
    // 応答前から効いている（楽観的更新）
    expect(result.current.byPage.get(5)?.doublePage).toBe(true);
    expect(mockUpdate).toHaveBeenCalledWith(1, 5, { doublePage: true });

    await act(async () => {
      resolve(attr(5, { doublePage: true, bookmark: 'サーバ側で整えた章題' }));
    });
    expect(result.current.byPage.get(5)?.bookmark).toBe('サーバ側で整えた章題');
  });

  it('部分更新は既存の他の値を残し、キー省略は変更しない', async () => {
    mockGet.mockResolvedValue({ attributes: [attr(4, { type: 'InnerCover', bookmark: '第1話' })] });
    mockUpdate.mockImplementation((_id: number, page: number) =>
      Promise.resolve(attr(page, { type: 'InnerCover', bookmark: '第1話', doublePage: false }))
    );

    const { result } = renderHook(() => usePageAttributes(1));
    await waitFor(() => expect(result.current.byPage.size).toBe(1));

    await act(async () => {
      await result.current.save(4, { doublePage: false });
    });
    const row = result.current.byPage.get(4);
    expect(row).toEqual(attr(4, { type: 'InnerCover', bookmark: '第1話', doublePage: false }));
  });

  it('3 値すべて null になったら行を消す（楽観更新・応答ともに）', async () => {
    mockGet.mockResolvedValue({ attributes: [attr(4, { type: 'FrontCover' })] });
    mockUpdate.mockResolvedValue(attr(4));

    const { result } = renderHook(() => usePageAttributes(1));
    await waitFor(() => expect(result.current.byPage.size).toBe(1));

    await act(async () => {
      await result.current.save(4, { type: null });
    });
    expect(result.current.byPage.has(4)).toBe(false);
    expect(result.current.list).toEqual([]);
  });

  it('保存に失敗しても楽観的更新は戻さない（再読込で戻る）', async () => {
    mockGet.mockResolvedValue({ attributes: [] });
    mockUpdate.mockRejectedValue(new Error('403'));

    const { result } = renderHook(() => usePageAttributes(1));
    await waitFor(() => expect(mockGet).toHaveBeenCalled());

    await act(async () => {
      await result.current.save(2, { bookmark: '章' });
    });
    expect(result.current.byPage.get(2)?.bookmark).toBe('章');
  });

  it('save は成功すると true を返す', async () => {
    mockGet.mockResolvedValue({ attributes: [] });
    mockUpdate.mockResolvedValue(attr(2, { bookmark: '章' }));

    const { result } = renderHook(() => usePageAttributes(1));
    await waitFor(() => expect(mockGet).toHaveBeenCalled());

    let resolved: boolean | undefined;
    await act(async () => {
      resolved = await result.current.save(2, { bookmark: '章' });
    });
    expect(resolved).toBe(true);
  });

  it('save は失敗すると false を返し、楽観的更新はそのまま残す', async () => {
    mockGet.mockResolvedValue({ attributes: [] });
    mockUpdate.mockRejectedValue(new Error('403'));

    const { result } = renderHook(() => usePageAttributes(1));
    await waitFor(() => expect(mockGet).toHaveBeenCalled());

    let resolved: boolean | undefined;
    await act(async () => {
      resolved = await result.current.save(2, { bookmark: '章' });
    });
    expect(resolved).toBe(false);
    expect(result.current.byPage.get(2)?.bookmark).toBe('章');
  });

  // 着地の補正（useLandingCorrection）が「ヒントが揃った」と判断するための旗
  it('取得が終わるまで loaded は false、終わると true', async () => {
    let resolveGet: (v: { attributes: PageAttribute[] }) => void = () => {};
    mockGet.mockReturnValue(new Promise<{ attributes: PageAttribute[] }>((r) => (resolveGet = r)));

    const { result } = renderHook(() => usePageAttributes(1));
    expect(result.current.loaded).toBe(false);

    await act(async () => {
      resolveGet({ attributes: [] });
    });
    expect(result.current.loaded).toBe(true);
  });

  it('取得に失敗しても loaded は true（属性なしとして確定する）', async () => {
    mockGet.mockRejectedValue(new Error('network'));

    const { result } = renderHook(() => usePageAttributes(1));
    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(result.current.byPage.size).toBe(0);
  });

  it('作品が切り替わったら loaded は false に戻り、取得が終わると true', async () => {
    let resolveSecond: (v: { attributes: PageAttribute[] }) => void = () => {};
    mockGet.mockImplementation((id: number) =>
      id === 1
        ? Promise.resolve({ attributes: [] })
        : new Promise<{ attributes: PageAttribute[] }>((r) => (resolveSecond = r))
    );

    const { result, rerender } = renderHook(({ id }) => usePageAttributes(id), {
      initialProps: { id: 1 }
    });
    await waitFor(() => expect(result.current.loaded).toBe(true));

    rerender({ id: 2 });
    expect(result.current.loaded).toBe(false);

    await act(async () => {
      resolveSecond({ attributes: [] });
    });
    expect(result.current.loaded).toBe(true);
  });

  // バリアント / 読了後の遷移では画面を作り直さずに作品 id だけ変わるため、
  // 前の作品の行を新しい作品の表示に混ぜない
  it('作品が切り替わったら、取得が終わるまで前の作品の行を見せない', async () => {
    let resolveSecond: (v: { attributes: PageAttribute[] }) => void = () => {};
    mockGet.mockImplementation((id: number) =>
      id === 1
        ? Promise.resolve({ attributes: [attr(3)] })
        : new Promise<{ attributes: PageAttribute[] }>((r) => (resolveSecond = r))
    );

    const { result, rerender } = renderHook(({ id }) => usePageAttributes(id), {
      initialProps: { id: 1 }
    });
    await waitFor(() => expect(result.current.byPage.size).toBe(1));

    rerender({ id: 2 });
    expect(result.current.byPage.size).toBe(0);

    await act(async () => {
      resolveSecond({ attributes: [attr(9), attr(10)] });
    });
    expect(result.current.list.map((a) => a.page)).toEqual([9, 10]);
  });
});
