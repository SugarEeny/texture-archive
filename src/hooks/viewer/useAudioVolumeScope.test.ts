import { describe, it, expect, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useAudioVolumeScope } from './useAudioVolumeScope';
import { SCOPE_KEY } from './audioVolumeStore';

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

describe('useAudioVolumeScope', () => {
  it('未設定なら local を返す', () => {
    const { result } = renderHook(() => useAudioVolumeScope());
    expect(result.current.scope).toBe('local');
  });

  it('保存済み値を初期値にする', () => {
    localStorage.setItem(SCOPE_KEY, 'session');
    const { result } = renderHook(() => useAudioVolumeScope());
    expect(result.current.scope).toBe('session');
  });

  it('setScope で localStorage に保存し状態更新', () => {
    const { result } = renderHook(() => useAudioVolumeScope());
    act(() => result.current.setScope('memory'));
    expect(result.current.scope).toBe('memory');
    expect(localStorage.getItem(SCOPE_KEY)).toBe('memory');
  });
});
