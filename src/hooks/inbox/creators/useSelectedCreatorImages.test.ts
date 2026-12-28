import { describe, expect, it, vi, beforeEach } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';

vi.mock('../../../services/api', () => ({
  api: { getCreatorProfile: vi.fn() }
}));

import { api } from '../../../services/api';
import { useSelectedCreatorImages } from './useSelectedCreatorImages';

const mockGet = vi.mocked(api.getCreatorProfile);
const profile = (id: number, iconPath: string | null, coverPath: string | null) =>
  ({ id, name: `c${id}`, iconPath, coverPath }) as never;

beforeEach(() => vi.clearAllMocks());

describe('useSelectedCreatorImages', () => {
  it('選択が無ければ取らず null', () => {
    const { result } = renderHook(() => useSelectedCreatorImages(null));
    expect(result.current.master).toBeNull();
    expect(mockGet).not.toHaveBeenCalled();
  });

  it('選択中のクリエイターの画像の保存先を取る', async () => {
    mockGet.mockResolvedValue(profile(7, 'i.png', 'c.webp'));
    const { result } = renderHook(() => useSelectedCreatorImages(7));
    await waitFor(() =>
      expect(result.current.master).toEqual({ id: 7, iconPath: 'i.png', coverPath: 'c.webp' })
    );
    expect(mockGet).toHaveBeenCalledWith(7);
  });

  it('選び直したら前の人の画像を出さない（新しい応答まで null）', async () => {
    mockGet.mockResolvedValueOnce(profile(7, 'i.png', null));
    const { result, rerender } = renderHook(({ id }) => useSelectedCreatorImages(id), {
      initialProps: { id: 7 as number | null }
    });
    await waitFor(() => expect(result.current.master?.id).toBe(7));
    let resolve: (v: never) => void = () => {};
    mockGet.mockReturnValueOnce(new Promise((r) => (resolve = r)));
    rerender({ id: 8 });
    expect(result.current.master).toBeNull();
    await act(async () => resolve(profile(8, null, 'c8.webp')));
    expect(result.current.master).toEqual({ id: 8, iconPath: null, coverPath: 'c8.webp' });
  });

  it('reload で取り直す（確定で画像が埋まった後に使う）', async () => {
    mockGet.mockResolvedValueOnce(profile(7, null, null));
    const { result } = renderHook(() => useSelectedCreatorImages(7));
    await waitFor(() => expect(result.current.master?.iconPath).toBeNull());
    mockGet.mockResolvedValueOnce(profile(7, 'filled.png', null));
    act(() => result.current.reload());
    await waitFor(() => expect(result.current.master?.iconPath).toBe('filled.png'));
  });

  it('取得に失敗したら null（見出しは届いた画像だけで決まる）', async () => {
    mockGet.mockRejectedValue(new Error('x'));
    const { result } = renderHook(() => useSelectedCreatorImages(7));
    await waitFor(() => expect(mockGet).toHaveBeenCalled());
    expect(result.current.master).toBeNull();
  });
});
