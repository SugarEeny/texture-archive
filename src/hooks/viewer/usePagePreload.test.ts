import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook } from '@testing-library/react';
import { usePagePreload } from './usePagePreload';
import { api } from '../../services/api';

class MockImage {
  src = '';
}

beforeEach(() => {
  vi.stubGlobal('Image', MockImage);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('usePagePreload', () => {
  it('paged（非 spread）では前後 2 ページ分を先読みする', () => {
    const created: MockImage[] = [];
    vi.stubGlobal(
      'Image',
      class extends MockImage {
        constructor() {
          super();
          created.push(this);
        }
      }
    );
    renderHook(() => usePagePreload(1, 5, 10, 'single', 'light', new Set()));
    const urls = created.map((img) => img.src).sort();
    expect(urls).toEqual([3, 4, 6, 7].map((n) => api.getContentPageUrl(1, n, 'light')).sort());
  });

  it('spread では前後 3 ページ分を先読みする', () => {
    const created: MockImage[] = [];
    vi.stubGlobal(
      'Image',
      class extends MockImage {
        constructor() {
          super();
          created.push(this);
        }
      }
    );
    renderHook(() => usePagePreload(1, 5, 10, 'spread', 'light', new Set()));
    const urls = created.map((img) => img.src).sort();
    expect(urls).toEqual(
      [2, 3, 4, 6, 7, 8].map((n) => api.getContentPageUrl(1, n, 'light')).sort()
    );
  });

  it('totalPages の範囲外（前後の端）は先読みしない', () => {
    const created: MockImage[] = [];
    vi.stubGlobal(
      'Image',
      class extends MockImage {
        constructor() {
          super();
          created.push(this);
        }
      }
    );
    renderHook(() => usePagePreload(1, 1, 2, 'single', 'light', new Set()));
    const urls = created.map((img) => img.src);
    expect(urls).toEqual([api.getContentPageUrl(1, 2, 'light')]);
  });

  it('hidden にあるページは先読みしない（未表示の psd）', () => {
    const created: MockImage[] = [];
    vi.stubGlobal(
      'Image',
      class extends MockImage {
        constructor() {
          super();
          created.push(this);
        }
      }
    );
    renderHook(() => usePagePreload(1, 5, 10, 'single', 'light', new Set([6, 7])));
    const urls = created.map((img) => img.src).sort();
    expect(urls).toEqual([3, 4].map((n) => api.getContentPageUrl(1, n, 'light')).sort());
  });

  it('アンマウント時に先読み画像の src を空にする', () => {
    const created: MockImage[] = [];
    vi.stubGlobal(
      'Image',
      class extends MockImage {
        constructor() {
          super();
          created.push(this);
        }
      }
    );
    const { unmount } = renderHook(() => usePagePreload(1, 5, 10, 'single', 'light', new Set()));
    expect(created.length).toBeGreaterThan(0);
    unmount();
    expect(created.every((img) => img.src === '')).toBe(true);
  });
});
