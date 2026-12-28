import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';

vi.mock('../services/api', () => ({ api: { getContent: vi.fn() } }));

import { api } from '../services/api';
import { createMockContentDetail } from '../test-utils/mockContentDetail';
import { useCardDownloadModal } from './useCardDownloadModal';

const mockGetContent = vi.mocked(api.getContent);
const detail = createMockContentDetail({ id: 7, title: '作品タイトル' });

beforeEach(() => {
  mockGetContent.mockReset();
});

describe('useCardDownloadModal', () => {
  it('開くと詳細を取り直す', async () => {
    // 一覧の payload にはバリアントの files が無いため
    mockGetContent.mockResolvedValue(detail);
    const { result } = renderHook(() => useCardDownloadModal());

    act(() => result.current.openDownloadModal(7));

    expect(result.current.open).toBe(true);
    expect(mockGetContent).toHaveBeenCalledWith(7);
    await waitFor(() => expect(result.current.content).toEqual(detail));
    expect(result.current.isLoading).toBe(false);
  });

  it('取得中は content が null のまま', () => {
    mockGetContent.mockReturnValue(new Promise(() => {}));
    const { result } = renderHook(() => useCardDownloadModal());

    act(() => result.current.openDownloadModal(7));

    expect(result.current.isLoading).toBe(true);
    expect(result.current.content).toBeNull();
  });

  it('取得に失敗したらエラーを持つ', async () => {
    mockGetContent.mockRejectedValue(new Error('取得できません'));
    const { result } = renderHook(() => useCardDownloadModal());

    act(() => result.current.openDownloadModal(7));

    await waitFor(() => expect(result.current.error).toBe('取得できません'));
    expect(result.current.isLoading).toBe(false);
  });

  it('閉じると状態を捨てる', async () => {
    mockGetContent.mockResolvedValue(detail);
    const { result } = renderHook(() => useCardDownloadModal());
    act(() => result.current.openDownloadModal(7));
    await waitFor(() => expect(result.current.content).not.toBeNull());

    act(() => result.current.closeModal());

    expect(result.current.open).toBe(false);
    expect(result.current.content).toBeNull();
  });

  it('別の作品を開くと前回の内容を持ち越さない', async () => {
    mockGetContent.mockResolvedValue(detail);
    const { result } = renderHook(() => useCardDownloadModal());
    act(() => result.current.openDownloadModal(7));
    await waitFor(() => expect(result.current.content).not.toBeNull());

    mockGetContent.mockReturnValue(new Promise(() => {}));
    act(() => result.current.openDownloadModal(8));

    expect(result.current.content).toBeNull();
    expect(result.current.isLoading).toBe(true);
  });
});
