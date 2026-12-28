import { describe, it, expect, vi } from 'vitest';
import { renderHook } from '@testing-library/react';
import {
  ViewerPageSourceContext,
  useViewerPageSource,
  type ViewerPageSourceValue
} from './ViewerPageSourceContext';
import { api } from '../services/api';

describe('useViewerPageSource', () => {
  it('Provider 無しでは api.getContentPageUrl だけを使う縮退実装を返す（既存テストを壊さないため）', () => {
    const { result } = renderHook(() => useViewerPageSource(5));
    expect(result.current.viewFor(3)).toEqual({
      kind: 'image',
      src: api.getContentPageUrl(5, 3),
      psdName: null
    });
  });

  it('Provider 無しでは downloadUrlFor は null（files 情報を持たないため求められない）', () => {
    const { result } = renderHook(() => useViewerPageSource(5));
    expect(result.current.downloadUrlFor(3)).toBeNull();
  });

  it('Provider 無しでは reveal は呼んでも例外にならない（no-op）', () => {
    const { result } = renderHook(() => useViewerPageSource(5));
    expect(() => result.current.reveal(3)).not.toThrow();
  });

  it('Provider があればその値をそのまま返す', () => {
    const value: ViewerPageSourceValue = {
      viewFor: vi.fn(() => ({ kind: 'image' as const, src: 'x', psdName: null })),
      reveal: vi.fn(),
      downloadUrlFor: vi.fn(() => 'https://example.com/dl')
    };
    const { result } = renderHook(() => useViewerPageSource(5), {
      wrapper: ({ children }) => (
        <ViewerPageSourceContext.Provider value={value}>
          {children}
        </ViewerPageSourceContext.Provider>
      )
    });
    expect(result.current).toBe(value);
  });
});
