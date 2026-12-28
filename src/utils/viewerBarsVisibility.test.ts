import { describe, it, expect, beforeEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import {
  resetViewerBarsVisibleForTest,
  usePublishViewerBarsVisible,
  useViewerBarsVisible
} from './viewerBarsVisibility';

describe('viewerBarsVisibility', () => {
  beforeEach(() => resetViewerBarsVisibleForTest());

  it('どのビューアーも知らせていなければ出ている扱い', () => {
    const { result } = renderHook(() => useViewerBarsVisible());
    expect(result.current).toBe(true);
  });

  it('ビューアーが知らせた表示状態に追従する', () => {
    const reader = renderHook(() => useViewerBarsVisible());
    const pub = renderHook(({ v }) => usePublishViewerBarsVisible(v), {
      initialProps: { v: false }
    });
    expect(reader.result.current).toBe(false);
    pub.rerender({ v: true });
    expect(reader.result.current).toBe(true);
  });

  it('知らせる側がアンマウントしたら出ている扱いへ戻す（隠れたまま残らない）', () => {
    const reader = renderHook(() => useViewerBarsVisible());
    const pub = renderHook(() => usePublishViewerBarsVisible(false));
    expect(reader.result.current).toBe(false);
    pub.unmount();
    expect(reader.result.current).toBe(true);
  });
});
