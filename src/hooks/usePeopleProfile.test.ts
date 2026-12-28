import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { usePeopleProfile } from './usePeopleProfile';
import { api } from '../services/api';
import type { CreatorProfile, PublisherProfile } from '../services/api';

vi.mock('../services/api');

const mockCreatorProfile: CreatorProfile = {
  id: 1,
  name: 'ゆうき',
  distinguishingText: null,
  iconPath: null,
  coverPath: null,
  adult: null,
  totalCount: 3,
  aliases: [],
  roleCounts: [{ roleId: 'author', roleName: '作者', count: 3 }],
  links: []
};
const mockPublisherProfile: PublisherProfile = {
  id: 1,
  name: 'サンプル出版A',
  iconPath: null,
  totalCount: 5,
  aliases: [],
  links: []
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(api.getCreatorProfile).mockResolvedValue(mockCreatorProfile);
  vi.mocked(api.getPublisherProfile).mockResolvedValue(mockPublisherProfile);
});

describe('usePeopleProfile', () => {
  it('初期状態は profile=null isLoading=true', async () => {
    const { result } = renderHook(() => usePeopleProfile('creator', 1));
    expect(result.current.profile).toBeNull();
    expect(result.current.isLoading).toBe(true);
    await act(async () => {});
  });

  it("kind='creator' のとき getCreatorProfile(id) を呼ぶ", async () => {
    const { result } = renderHook(() => usePeopleProfile('creator', 1));
    await act(async () => {});
    expect(api.getCreatorProfile).toHaveBeenCalledWith(1);
    expect(result.current.profile).toEqual(mockCreatorProfile);
  });

  it("kind='publisher' のとき getPublisherProfile(id) を呼ぶ", async () => {
    const { result } = renderHook(() => usePeopleProfile('publisher', 1));
    await act(async () => {});
    expect(api.getPublisherProfile).toHaveBeenCalledWith(1);
    expect(result.current.profile).toEqual(mockPublisherProfile);
  });

  it('id が変わると再取得される', async () => {
    const { rerender } = renderHook(({ id }) => usePeopleProfile('creator', id), {
      initialProps: { id: 1 }
    });
    await act(async () => {});
    rerender({ id: 2 });
    await act(async () => {});
    expect(api.getCreatorProfile).toHaveBeenNthCalledWith(2, 2);
  });

  it('取得失敗時は notFound=true になる', async () => {
    vi.mocked(api.getCreatorProfile).mockRejectedValue(new Error('404'));
    const { result } = renderHook(() => usePeopleProfile('creator', 999));
    await act(async () => {});
    expect(result.current.notFound).toBe(true);
    expect(result.current.isLoading).toBe(false);
  });
});
