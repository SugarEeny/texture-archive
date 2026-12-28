import { describe, it, expect, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { usePeopleViewMode } from './usePeopleViewMode';
import { setPeopleViewMode, resetPeopleViewStoreForTest } from '../utils/peopleViewStore';

beforeEach(() => {
  localStorage.clear();
  resetPeopleViewStoreForTest();
});

describe('usePeopleViewMode', () => {
  it('既定値 list を返す', () => {
    const { result } = renderHook(() => usePeopleViewMode());
    expect(result.current).toBe('list');
  });

  it('ストアの更新に追従して再レンダーされる', () => {
    const { result } = renderHook(() => usePeopleViewMode());
    act(() => {
      setPeopleViewMode('card');
    });
    expect(result.current).toBe('card');
  });
});
