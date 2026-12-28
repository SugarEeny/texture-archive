import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

vi.mock('../services/api');

import { api } from '../services/api';
import { useMasterTags } from './useMasterTags';

async function setup() {
  const hook = renderHook(() => useMasterTags());
  await waitFor(() => expect(hook.result.current.isLoading).toBe(false));
  vi.mocked(api.getAllTagsWithDetails).mockClear();
  return hook;
}

const file = new File(['x'], 'a.png', { type: 'image/png' });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.getTagCategoriesWithCount).mockResolvedValue([]);
  vi.mocked(api.getAllTagsWithDetails).mockResolvedValue([]);
  vi.mocked(api.updateTag).mockResolvedValue(undefined);
  vi.mocked(api.uploadTagIcon).mockResolvedValue(undefined);
  vi.mocked(api.setTagIconFromContent).mockResolvedValue(undefined);
  vi.mocked(api.removeTagIcon).mockResolvedValue(undefined);
});

describe('useMasterTags.updateTag（画像）', () => {
  it('画像なしなら PUT だけして再取得する', async () => {
    const { result } = await setup();
    await act(() => result.current.updateTag(5, { title: 'x' }));
    expect(api.updateTag).toHaveBeenCalledWith(5, { title: 'x' });
    expect(api.uploadTagIcon).not.toHaveBeenCalled();
    expect(api.getAllTagsWithDetails).toHaveBeenCalledTimes(1);
  });

  it('file は PUT のあとにアップロードし、そのあと再取得する', async () => {
    const order: string[] = [];
    vi.mocked(api.updateTag).mockImplementation(async () => void order.push('put'));
    vi.mocked(api.uploadTagIcon).mockImplementation(async () => void order.push('image'));
    vi.mocked(api.getAllTagsWithDetails).mockImplementation(async () => {
      order.push('refetch');
      return [];
    });
    const { result } = await setup();
    order.length = 0;
    await act(() => result.current.updateTag(5, { title: 'x' }, { kind: 'file', file }));
    expect(order).toEqual(['put', 'image', 'refetch']);
    expect(api.uploadTagIcon).toHaveBeenCalledWith(5, file);
  });

  it('content は from-content、clear は remove を呼ぶ', async () => {
    const { result } = await setup();
    await act(() =>
      result.current.updateTag(
        5,
        { title: 'x' },
        { kind: 'content', contentId: 9, previewUrl: '/t' }
      )
    );
    expect(api.setTagIconFromContent).toHaveBeenCalledWith(5, 9);
    await act(() => result.current.updateTag(5, { title: 'x' }, { kind: 'clear' }));
    expect(api.removeTagIcon).toHaveBeenCalledWith(5);
  });

  it('data が null なら PUT せず画像だけ更新する', async () => {
    const { result } = await setup();
    await act(() => result.current.updateTag(5, null, { kind: 'file', file }));
    expect(api.updateTag).not.toHaveBeenCalled();
    expect(api.uploadTagIcon).toHaveBeenCalledWith(5, file);
  });

  it('画像 API が失敗したら、他の項目は保存済みと分かる文言で投げ、再取得は行う', async () => {
    vi.mocked(api.uploadTagIcon).mockRejectedValue(new Error('画像ではありません'));
    const { result } = await setup();
    let message = '';
    await act(async () => {
      await result.current
        .updateTag(5, { title: 'x' }, { kind: 'file', file })
        .catch((e: Error) => (message = e.message));
    });
    expect(message).toContain('他の項目は保存しました');
    expect(message).toContain('画像ではありません');
    expect(api.getAllTagsWithDetails).toHaveBeenCalledTimes(1);
  });

  it('data が null で画像だけ失敗したときは「他の項目は保存」と言わない', async () => {
    vi.mocked(api.uploadTagIcon).mockRejectedValue(new Error('画像ではありません'));
    const { result } = await setup();
    let message = '';
    await act(async () => {
      await result.current
        .updateTag(5, null, { kind: 'file', file })
        .catch((e: Error) => (message = e.message));
    });
    expect(message).toBe('画像ではありません');
  });
});
