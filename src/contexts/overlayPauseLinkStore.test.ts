import { describe, it, expect, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useOverlayPauseLinkSetting, resetOverlayPauseLinkForTest } from './overlayPauseLinkStore';

beforeEach(() => {
  localStorage.clear();
  resetOverlayPauseLinkForTest();
});

describe('overlayPauseLinkStore', () => {
  it('既定は ON（ユーザー判断で 2026-12-05 に変更）', () => {
    const { result } = renderHook(() => useOverlayPauseLinkSetting());
    expect(result.current.pauseLinkEnabled).toBe(true);
  });

  it('一度 OFF にした端末は OFF のまま', () => {
    localStorage.setItem('ta:overlay:pauseLink', 'false');
    resetOverlayPauseLinkForTest();
    const { result } = renderHook(() => useOverlayPauseLinkSetting());
    expect(result.current.pauseLinkEnabled).toBe(false);
  });

  it('切り替えで localStorage に保存され、全インスタンスへ反映される', () => {
    const a = renderHook(() => useOverlayPauseLinkSetting());
    const b = renderHook(() => useOverlayPauseLinkSetting());
    act(() => a.result.current.setPauseLinkEnabled(false));
    expect(localStorage.getItem('ta:overlay:pauseLink')).toBe('false');
    expect(b.result.current.pauseLinkEnabled).toBe(false);
  });

  it('reset 後は localStorage から読み戻す', () => {
    localStorage.setItem('ta:overlay:pauseLink', 'true');
    resetOverlayPauseLinkForTest();
    const { result } = renderHook(() => useOverlayPauseLinkSetting());
    expect(result.current.pauseLinkEnabled).toBe(true);
  });
});
