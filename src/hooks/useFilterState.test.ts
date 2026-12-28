import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import React from 'react';
import { useFilterState, FILTER_PARAM_KEYS } from './useFilterState';
import { defaultFilterState } from '../types/ui';

function wrapper({ children }: { children: React.ReactNode }) {
  return React.createElement(MemoryRouter, { initialEntries: ['/contents'] }, children);
}

function wrapperWithParams(search: string) {
  return function ({ children }: { children: React.ReactNode }) {
    return React.createElement(MemoryRouter, { initialEntries: [`/contents${search}`] }, children);
  };
}

describe('useFilterState', () => {
  it('URL params なし → デフォルト FilterState', () => {
    const { result } = renderHook(() => useFilterState(), { wrapper });
    expect(result.current.filterState).toEqual(defaultFilterState);
  });

  it('?ct=manga,game → contentTypes: ["manga","game"]', () => {
    const { result } = renderHook(() => useFilterState(), {
      wrapper: wrapperWithParams('?ct=manga,game')
    });
    expect(result.current.filterState.contentTypes).toEqual(['manga', 'game']);
  });

  it('?mr=general,r18 → maturityRatings: ["general","r18"]', () => {
    const { result } = renderHook(() => useFilterState(), {
      wrapper: wrapperWithParams('?mr=general,r18')
    });
    expect(result.current.filterState.maturityRatings).toEqual(['general', 'r18']);
  });

  it('?pt=purchase → platformTypes: ["purchase"]', () => {
    const { result } = renderHook(() => useFilterState(), {
      wrapper: wrapperWithParams('?pt=purchase')
    });
    expect(result.current.filterState.platformTypes).toEqual(['purchase']);
  });

  it('?pid=1,3 → platformIds: [1, 3]', () => {
    const { result } = renderHook(() => useFilterState(), {
      wrapper: wrapperWithParams('?pid=1,3')
    });
    expect(result.current.filterState.platformIds).toEqual([1, 3]);
  });

  it('?tag=1,2&notag=5&tagMode=and → includeTags/excludeTags/tagMode', () => {
    const { result } = renderHook(() => useFilterState(), {
      wrapper: wrapperWithParams('?tag=1,2&notag=5&tagMode=and')
    });
    expect(result.current.filterState.includeTags).toEqual([1, 2]);
    expect(result.current.filterState.excludeTags).toEqual([5]);
    expect(result.current.filterState.tagMode).toBe('and');
  });

  it('tagMode がない場合デフォルト "or"', () => {
    const { result } = renderHook(() => useFilterState(), {
      wrapper: wrapperWithParams('?tag=1')
    });
    expect(result.current.filterState.tagMode).toBe('or');
  });

  it('?progress=none,completed → progress: ["none","completed"]', () => {
    const { result } = renderHook(() => useFilterState(), {
      wrapper: wrapperWithParams('?progress=none,completed')
    });
    expect(result.current.filterState.progress).toEqual(['none', 'completed']);
  });

  it('?pdfrom=2024-01-01&pdto=2024-12-31 → purchaseDateFrom/To', () => {
    const { result } = renderHook(() => useFilterState(), {
      wrapper: wrapperWithParams('?pdfrom=2024-01-01&pdto=2024-12-31')
    });
    expect(result.current.filterState.purchaseDateFrom).toBe('2024-01-01');
    expect(result.current.filterState.purchaseDateTo).toBe('2024-12-31');
  });

  it('?rdfrom=2023-01-01 → releaseDateFrom', () => {
    const { result } = renderHook(() => useFilterState(), {
      wrapper: wrapperWithParams('?rdfrom=2023-01-01')
    });
    expect(result.current.filterState.releaseDateFrom).toBe('2023-01-01');
  });

  it('activeFilterCount: フィルター未適用なら 0', () => {
    const { result } = renderHook(() => useFilterState(), { wrapper });
    expect(result.current.activeFilterCount).toBe(0);
  });

  it('activeFilterCount: contentTypes 1件でカウント1', () => {
    const { result } = renderHook(() => useFilterState(), {
      wrapper: wrapperWithParams('?ct=manga')
    });
    expect(result.current.activeFilterCount).toBe(1);
  });

  it('activeFilterCount: 複数カテゴリはカテゴリ数でカウント', () => {
    const { result } = renderHook(() => useFilterState(), {
      wrapper: wrapperWithParams('?ct=manga,game&mr=general&progress=none')
    });
    // contentTypes(1) + maturityRatings(1) + progress(1) = 3
    expect(result.current.activeFilterCount).toBe(3);
  });

  it('setFilter で filterState を更新しURL paramsに反映', () => {
    const { result } = renderHook(() => useFilterState(), { wrapper });
    act(() => {
      result.current.setFilter({ contentTypes: ['manga'] });
    });
    expect(result.current.filterState.contentTypes).toEqual(['manga']);
  });

  it('clearFilter で全フィルターをリセット', () => {
    const { result } = renderHook(() => useFilterState(), {
      wrapper: wrapperWithParams('?ct=manga&mr=general')
    });
    act(() => {
      result.current.clearFilter();
    });
    expect(result.current.filterState).toEqual(defaultFilterState);
    expect(result.current.activeFilterCount).toBe(0);
  });

  describe('マイリスト絞り込み（list）', () => {
    it('URL の list を数値で読む', () => {
      const { result } = renderHook(() => useFilterState(), {
        wrapper: wrapperWithParams('?list=7')
      });
      expect(result.current.filterState.list).toBe(7);
    });

    it('未指定・0・非数値は null に倒す（リスト id は 1 始まり）', () => {
      for (const q of ['', '?list=0', '?list=abc']) {
        const { result } = renderHook(() => useFilterState(), { wrapper: wrapperWithParams(q) });
        expect(result.current.filterState.list).toBeNull();
      }
    });

    it('setFilter で URL に反映し、null で消える', () => {
      const { result } = renderHook(() => useFilterState(), { wrapper });
      act(() => {
        result.current.setFilter({ list: 3 });
      });
      expect(result.current.filterState.list).toBe(3);
      act(() => {
        result.current.setFilter({ list: null });
      });
      expect(result.current.filterState.list).toBeNull();
    });

    it('絞り込み件数に数える', () => {
      const { result } = renderHook(() => useFilterState(), {
        wrapper: wrapperWithParams('?list=7')
      });
      expect(result.current.activeFilterCount).toBe(1);
    });

    // FILTER_PARAM_KEYS に載せることで customViewQuery の VIEW_QUERY_KEYS にも自動で乗り、
    // カスタムビューとして保存できる。clearFilter でも消える
    it('FILTER_PARAM_KEYS に含まれ clearFilter で消える', () => {
      expect(FILTER_PARAM_KEYS).toContain('list');
      const { result } = renderHook(() => useFilterState(), {
        wrapper: wrapperWithParams('?list=7&ct=manga')
      });
      act(() => {
        result.current.clearFilter();
      });
      expect(result.current.filterState.list).toBeNull();
    });
  });

  describe('日付プリセット（相対の期間）', () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date(2026, 10, 24, 12));
    });
    afterEach(() => vi.useRealTimers());

    it('?pdpreset=last7d → 印と今日基準の from/to が入る', () => {
      const { result } = renderHook(() => useFilterState(), {
        wrapper: wrapperWithParams('?pdpreset=last7d')
      });
      expect(result.current.filterState.purchaseDatePreset).toBe('last7d');
      expect(result.current.filterState.purchaseDateFrom).toBe('2026-11-18');
      expect(result.current.filterState.purchaseDateTo).toBe('2026-11-24');
    });

    it('?rdpreset=thisMonth → リリース日側も同様', () => {
      const { result } = renderHook(() => useFilterState(), {
        wrapper: wrapperWithParams('?rdpreset=thisMonth')
      });
      expect(result.current.filterState.releaseDatePreset).toBe('thisMonth');
      expect(result.current.filterState.releaseDateFrom).toBe('2026-11-01');
      expect(result.current.filterState.releaseDateTo).toBe('2026-11-30');
    });

    it('未知の印は無視して pdfrom/pdto を使う', () => {
      const { result } = renderHook(() => useFilterState(), {
        wrapper: wrapperWithParams('?pdpreset=bogus&pdfrom=2024-01-01&pdto=2024-02-01')
      });
      expect(result.current.filterState.purchaseDatePreset).toBeNull();
      expect(result.current.filterState.purchaseDateFrom).toBe('2024-01-01');
      expect(result.current.filterState.purchaseDateTo).toBe('2024-02-01');
    });

    it('setFilter で preset を渡すと pdpreset をセットし pdfrom/pdto を消す', () => {
      const { result } = renderHook(() => useFilterState(), {
        wrapper: wrapperWithParams('?pdfrom=2020-01-01&pdto=2020-02-01')
      });
      act(() => {
        result.current.setFilter({
          purchaseDatePreset: 'last30d',
          purchaseDateFrom: '2026-10-26',
          purchaseDateTo: '2026-11-24'
        });
      });
      expect(result.current.filterState.purchaseDatePreset).toBe('last30d');
      expect(result.current.filterState.purchaseDateFrom).toBe('2026-10-26');
    });

    it('preset を渡した URL には pdfrom/pdto が書かれない', () => {
      const seen: string[] = [];
      const { result } = renderHook(
        () => {
          const r = useFilterState();
          seen.push(r.filterState.purchaseDatePreset ?? '');
          return r;
        },
        { wrapper: wrapperWithParams('?pdfrom=2020-01-01') }
      );
      act(() => {
        result.current.setFilter({
          purchaseDatePreset: 'thisYear',
          purchaseDateFrom: '2026-01-01',
          purchaseDateTo: '2026-12-31'
        });
      });
      // 印から読み直した値であること（URL の pdfrom=2020 が残っていれば from は 2020 になる）
      expect(result.current.filterState.purchaseDateFrom).toBe('2026-01-01');
    });

    it('from/to と preset: null を同じ更新で渡すと印が消え入力値が残る', () => {
      const { result } = renderHook(() => useFilterState(), {
        wrapper: wrapperWithParams('?pdpreset=thisMonth')
      });
      act(() => {
        result.current.setFilter({
          purchaseDatePreset: null,
          purchaseDateFrom: '2026-11-05',
          purchaseDateTo: '2026-11-30'
        });
      });
      expect(result.current.filterState.purchaseDatePreset).toBeNull();
      expect(result.current.filterState.purchaseDateFrom).toBe('2026-11-05');
      expect(result.current.filterState.purchaseDateTo).toBe('2026-11-30');
    });

    it('全部 null で印と from/to が消える', () => {
      const { result } = renderHook(() => useFilterState(), {
        wrapper: wrapperWithParams('?rdpreset=thisMonth')
      });
      act(() => {
        result.current.setFilter({
          releaseDatePreset: null,
          releaseDateFrom: null,
          releaseDateTo: null
        });
      });
      expect(result.current.filterState.releaseDatePreset).toBeNull();
      expect(result.current.filterState.releaseDateFrom).toBeNull();
    });

    it('絞り込み件数に数え、FILTER_PARAM_KEYS に含まれ clearFilter で消える', () => {
      expect(FILTER_PARAM_KEYS).toContain('pdpreset');
      expect(FILTER_PARAM_KEYS).toContain('rdpreset');
      const { result } = renderHook(() => useFilterState(), {
        wrapper: wrapperWithParams('?pdpreset=lastMonth&rdpreset=last1y')
      });
      expect(result.current.activeFilterCount).toBe(2);
      act(() => {
        result.current.clearFilter();
      });
      expect(result.current.filterState.purchaseDatePreset).toBeNull();
      expect(result.current.filterState.releaseDatePreset).toBeNull();
    });
  });
});
