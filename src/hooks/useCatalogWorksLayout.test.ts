import { describe, it, expect, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useCatalogWorksLayout } from './useCatalogWorksLayout';
import { resetCatalogWorksLayoutStoreForTest } from '../utils/catalogWorksLayoutStore';

beforeEach(() => {
  localStorage.clear();
  resetCatalogWorksLayoutStoreForTest();
});

describe('useCatalogWorksLayout', () => {
  it('既定値 card を返す', () => {
    const { result } = renderHook(() => useCatalogWorksLayout());
    expect(result.current[0]).toBe('card');
  });

  it('更新関数で切り替えると、別の購読者も追従して再レンダーされる', () => {
    const a = renderHook(() => useCatalogWorksLayout());
    const b = renderHook(() => useCatalogWorksLayout());
    act(() => {
      a.result.current[1]('gallery');
    });
    expect(a.result.current[0]).toBe('gallery');
    expect(b.result.current[0]).toBe('gallery');
  });
});
