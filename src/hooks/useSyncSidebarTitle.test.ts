import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { useSyncSidebarTitle } from './useSyncSidebarTitle';

const mockSetCurrentContent = vi.fn();

vi.mock('../contexts/CurrentContentContext', () => ({
  useCurrentContent: () => ({ currentContent: null, setCurrentContent: mockSetCurrentContent })
}));

describe('useSyncSidebarTitle', () => {
  beforeEach(() => {
    mockSetCurrentContent.mockClear();
  });

  it('id と title が渡されると setCurrentContent を呼ぶ', () => {
    renderHook(() => useSyncSidebarTitle(1, 'テスト作品'));
    expect(mockSetCurrentContent).toHaveBeenCalledWith({ id: 1, title: 'テスト作品' });
  });

  it('id が undefined のとき setCurrentContent を呼ばない', () => {
    renderHook(() => useSyncSidebarTitle(undefined, 'タイトル'));
    expect(mockSetCurrentContent).not.toHaveBeenCalled();
  });

  it('title が undefined のとき setCurrentContent を呼ばない', () => {
    renderHook(() => useSyncSidebarTitle(1, undefined));
    expect(mockSetCurrentContent).not.toHaveBeenCalled();
  });

  it('title が変わると再呼び出しされる', () => {
    const { rerender } = renderHook(({ title }) => useSyncSidebarTitle(1, title), {
      initialProps: { title: '旧タイトル' }
    });
    expect(mockSetCurrentContent).toHaveBeenLastCalledWith({ id: 1, title: '旧タイトル' });

    rerender({ title: '新タイトル' });
    expect(mockSetCurrentContent).toHaveBeenLastCalledWith({ id: 1, title: '新タイトル' });
  });

  it('アンマウントしても setCurrentContent(null) は呼ばれない', () => {
    const { unmount } = renderHook(() => useSyncSidebarTitle(1, 'タイトル'));
    mockSetCurrentContent.mockClear();
    unmount();
    expect(mockSetCurrentContent).not.toHaveBeenCalled();
  });
});
