import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { CollectedFilesDetail } from '../../../server/helpers/inbox/collectedDtoTypes';
import { useCollectedFilesDetail } from './useCollectedFilesDetail';

// vi.fn が返した reject 済み Promise は vitest が未処理の拒否として拾ってしまうので、
// 失敗のケースは素の関数（impl）を経由して返す
const impl = vi.hoisted(() => ({
  current: (_id: number): Promise<unknown> => Promise.resolve(null)
}));
vi.mock('../../services/api', () => ({
  api: { getCollectedFiles: (id: number) => impl.current(id) }
}));

const detail = (tag: string): CollectedFilesDetail => ({ groups: [], tag }) as never;

describe('useCollectedFilesDetail', () => {
  let calls: number[];
  beforeEach(() => {
    calls = [];
  });
  const use = (fn: (id: number) => Promise<unknown>) => {
    impl.current = (id) => {
      calls.push(id);
      return fn(id);
    };
  };

  it('id が null なら取りに行かない', async () => {
    use(() => Promise.resolve(detail('a')));
    const { result } = renderHook(() => useCollectedFilesDetail(null));
    await act(async () => {});
    expect(result.current).toEqual({ detail: null, settled: false });
    expect(calls).toEqual([]);
  });

  it('取得中は settled が false', async () => {
    use(() => new Promise(() => {}));
    const { result } = renderHook(() => useCollectedFilesDetail(1));
    await act(async () => {});
    expect(result.current).toEqual({ detail: null, settled: false });
  });

  it('取れたら詳細を返し settled になる', async () => {
    use(() => Promise.resolve(detail('a')));
    const { result } = renderHook(() => useCollectedFilesDetail(1));
    await waitFor(() => expect(result.current).toEqual({ detail: detail('a'), settled: true }));
  });

  it('失敗したら詳細は null のまま settled になる（縮退）', async () => {
    use(() => Promise.reject(new Error('boom')));
    const { result } = renderHook(() => useCollectedFilesDetail(1));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(calls).toEqual([1]);
    expect(result.current).toEqual({ detail: null, settled: true });
  });

  it('id が変わったら古い応答は返さない', async () => {
    let resolveOld: (d: CollectedFilesDetail) => void = () => {};
    use((id) =>
      id === 1
        ? new Promise((r) => (resolveOld = r as typeof resolveOld))
        : Promise.resolve(detail('new'))
    );
    const { result, rerender } = renderHook(({ id }) => useCollectedFilesDetail(id), {
      initialProps: { id: 1 }
    });
    await waitFor(() => expect(calls).toEqual([1]));
    rerender({ id: 2 });
    await waitFor(() => expect(result.current.detail).toEqual(detail('new')));
    await act(async () => {
      resolveOld(detail('old'));
    });
    expect(result.current.detail).toEqual(detail('new'));
  });
});
