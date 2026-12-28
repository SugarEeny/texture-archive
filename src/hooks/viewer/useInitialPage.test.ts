import { describe, it, expect } from 'vitest';
import { renderHook } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import React from 'react';
import { useInitialPage } from './useInitialPage';

function wrapper(initialEntries: string[]) {
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return React.createElement(MemoryRouter, { initialEntries }, children);
  };
}

describe('useInitialPage', () => {
  it('?page=N がある場合はそのページを返す', () => {
    const { result } = renderHook(() => useInitialPage(), {
      wrapper: wrapper(['/contents/1/view?page=7'])
    });
    expect(result.current).toBe(7);
  });

  it('?page がない場合は 1 を返す (progress があっても無視)', () => {
    const { result } = renderHook(() => useInitialPage(), {
      wrapper: wrapper(['/contents/1/view'])
    });
    expect(result.current).toBe(1);
  });

  it('?page が不正値の場合は 1 を返す', () => {
    const { result } = renderHook(() => useInitialPage(), {
      wrapper: wrapper(['/contents/1/view?page=abc'])
    });
    expect(result.current).toBe(1);
  });

  it('?page=0 は不正値として 1 を返す', () => {
    const { result } = renderHook(() => useInitialPage(), {
      wrapper: wrapper(['/contents/1/view?page=0'])
    });
    expect(result.current).toBe(1);
  });
});
