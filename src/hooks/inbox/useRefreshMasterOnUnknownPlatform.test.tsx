import { describe, it, expect, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { MasterDataContext } from '@/contexts/MasterContext';
import type { MasterDataContextValue } from '@/contexts/MasterContext';
import { useRefreshMasterOnUnknownPlatform } from './useRefreshMasterOnUnknownPlatform';

type Items = Array<{ platformId: number }>;

function setup(platformIds: number[], isLoaded = true) {
  const refresh = vi.fn(async () => {});
  const value = {
    contentTypes: [],
    archiveTypes: [],
    archiveTypeAssignments: [],
    maturityRatings: [],
    creatorTypes: [],
    platforms: platformIds.map((id) => ({ id: String(id), name: `p${id}`, type: 'purchase' })),
    creatorsWithId: [],
    isLoaded,
    refresh
  } as unknown as MasterDataContextValue;
  const wrapper = ({ children }: { children: ReactNode }) => (
    <MasterDataContext.Provider value={value}>{children}</MasterDataContext.Provider>
  );
  return { refresh, wrapper };
}

describe('useRefreshMasterOnUnknownPlatform', () => {
  it('マスタに無い platformId が現れたら 1 回だけ読み直す', () => {
    const { refresh, wrapper } = setup([1]);
    const { rerender } = renderHook(
      ({ items }: { items: Items }) => useRefreshMasterOnUnknownPlatform(items),
      { wrapper, initialProps: { items: [{ platformId: 1 }] } }
    );
    expect(refresh).not.toHaveBeenCalled();
    rerender({ items: [{ platformId: 1 }, { platformId: 9 }] });
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('読み直しても出てこない id でループしない', () => {
    const { refresh, wrapper } = setup([1]);
    const { rerender } = renderHook(
      ({ items }: { items: Items }) => useRefreshMasterOnUnknownPlatform(items),
      { wrapper, initialProps: { items: [{ platformId: 9 }] } }
    );
    rerender({ items: [{ platformId: 9 }] });
    rerender({ items: [{ platformId: 9 }, { platformId: 9 }] });
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('別の未知 id が増えたらもう一度読み直す', () => {
    const { refresh, wrapper } = setup([]);
    const { rerender } = renderHook(
      ({ items }: { items: Items }) => useRefreshMasterOnUnknownPlatform(items),
      { wrapper, initialProps: { items: [{ platformId: 8 }] } }
    );
    rerender({ items: [{ platformId: 8 }, { platformId: 9 }] });
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it('マスタの初回読み込み前は何もしない', () => {
    const { refresh, wrapper } = setup([], false);
    renderHook(() => useRefreshMasterOnUnknownPlatform([{ platformId: 9 }]), { wrapper });
    expect(refresh).not.toHaveBeenCalled();
  });
});
