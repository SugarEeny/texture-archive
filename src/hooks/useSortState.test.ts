import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import React from 'react';
import { useSortState } from './useSortState';

function wrapper({ children }: { children: React.ReactNode }) {
  return React.createElement(MemoryRouter, { initialEntries: ['/contents'] }, children);
}

function wrapperWithParams(search: string) {
  return function ({ children }: { children: React.ReactNode }) {
    return React.createElement(MemoryRouter, { initialEntries: [`/contents${search}`] }, children);
  };
}

describe('useSortState', () => {
  describe('URL → SortState 変換', () => {
    it('?sort がない場合は空配列を返す', () => {
      const { result } = renderHook(() => useSortState(), { wrapper });
      expect(result.current.sortState).toEqual([]);
    });

    it('単一フィールドをパースする', () => {
      const { result } = renderHook(() => useSortState(), {
        wrapper: wrapperWithParams('?sort=date:desc')
      });
      expect(result.current.sortState).toEqual([{ field: 'date', order: 'desc' }]);
    });

    it('複数フィールドをパースする', () => {
      const { result } = renderHook(() => useSortState(), {
        wrapper: wrapperWithParams('?sort=date:desc,title:asc')
      });
      expect(result.current.sortState).toEqual([
        { field: 'date', order: 'desc' },
        { field: 'title', order: 'asc' }
      ]);
    });

    // ゴミ箱の既定ソート。ここに無いと URL（?sort=deletedAt:desc）から復元できない
    it('deletedAt をパースする', () => {
      const { result } = renderHook(() => useSortState(), {
        wrapper: wrapperWithParams('?sort=deletedAt:desc')
      });
      expect(result.current.sortState).toEqual([{ field: 'deletedAt', order: 'desc' }]);
    });

    it('不正なフォーマット(コロンなし)は無視する', () => {
      const { result } = renderHook(() => useSortState(), {
        wrapper: wrapperWithParams('?sort=invalid,date:desc')
      });
      expect(result.current.sortState).toEqual([{ field: 'date', order: 'desc' }]);
    });
  });

  describe('addField', () => {
    it('フィールドを末尾に追加する', () => {
      const { result } = renderHook(() => useSortState(), {
        wrapper: wrapperWithParams('?sort=date:desc')
      });
      act(() => {
        result.current.addField('title', 'asc');
      });
      expect(result.current.sortState).toEqual([
        { field: 'date', order: 'desc' },
        { field: 'title', order: 'asc' }
      ]);
    });

    it('すでに追加済みのフィールドは無視する', () => {
      const { result } = renderHook(() => useSortState(), {
        wrapper: wrapperWithParams('?sort=date:desc')
      });
      act(() => {
        result.current.addField('date', 'asc');
      });
      expect(result.current.sortState).toEqual([{ field: 'date', order: 'desc' }]);
    });

    it('空の状態から追加できる', () => {
      const { result } = renderHook(() => useSortState(), { wrapper });
      act(() => {
        result.current.addField('rating', 'desc');
      });
      expect(result.current.sortState).toEqual([{ field: 'rating', order: 'desc' }]);
    });
  });

  describe('removeField', () => {
    it('指定フィールドを削除する', () => {
      const { result } = renderHook(() => useSortState(), {
        wrapper: wrapperWithParams('?sort=date:desc,title:asc')
      });
      act(() => {
        result.current.removeField('date');
      });
      expect(result.current.sortState).toEqual([{ field: 'title', order: 'asc' }]);
    });

    it('存在しないフィールドを削除しても変化なし', () => {
      const { result } = renderHook(() => useSortState(), {
        wrapper: wrapperWithParams('?sort=date:desc')
      });
      act(() => {
        result.current.removeField('title');
      });
      expect(result.current.sortState).toEqual([{ field: 'date', order: 'desc' }]);
    });
  });

  describe('toggleOrder', () => {
    it('asc → desc に切り替わる', () => {
      const { result } = renderHook(() => useSortState(), {
        wrapper: wrapperWithParams('?sort=title:asc')
      });
      act(() => {
        result.current.toggleOrder('title');
      });
      expect(result.current.sortState).toEqual([{ field: 'title', order: 'desc' }]);
    });

    it('desc → asc に切り替わる', () => {
      const { result } = renderHook(() => useSortState(), {
        wrapper: wrapperWithParams('?sort=date:desc')
      });
      act(() => {
        result.current.toggleOrder('date');
      });
      expect(result.current.sortState).toEqual([{ field: 'date', order: 'asc' }]);
    });

    it('存在しないフィールドは何もしない', () => {
      const { result } = renderHook(() => useSortState(), {
        wrapper: wrapperWithParams('?sort=date:desc')
      });
      act(() => {
        result.current.toggleOrder('title');
      });
      expect(result.current.sortState).toEqual([{ field: 'date', order: 'desc' }]);
    });
  });

  describe('moveUp / moveDown', () => {
    it('moveUp: 2番目のアイテムを先頭に移動する', () => {
      const { result } = renderHook(() => useSortState(), {
        wrapper: wrapperWithParams('?sort=date:desc,title:asc,rating:desc')
      });
      act(() => {
        result.current.moveUp(1);
      });
      expect(result.current.sortState).toEqual([
        { field: 'title', order: 'asc' },
        { field: 'date', order: 'desc' },
        { field: 'rating', order: 'desc' }
      ]);
    });

    it('moveUp: 先頭アイテムは移動しない', () => {
      const { result } = renderHook(() => useSortState(), {
        wrapper: wrapperWithParams('?sort=date:desc,title:asc')
      });
      act(() => {
        result.current.moveUp(0);
      });
      expect(result.current.sortState).toEqual([
        { field: 'date', order: 'desc' },
        { field: 'title', order: 'asc' }
      ]);
    });

    it('moveDown: 先頭アイテムを2番目に移動する', () => {
      const { result } = renderHook(() => useSortState(), {
        wrapper: wrapperWithParams('?sort=date:desc,title:asc,rating:desc')
      });
      act(() => {
        result.current.moveDown(0);
      });
      expect(result.current.sortState).toEqual([
        { field: 'title', order: 'asc' },
        { field: 'date', order: 'desc' },
        { field: 'rating', order: 'desc' }
      ]);
    });

    it('moveDown: 末尾アイテムは移動しない', () => {
      const { result } = renderHook(() => useSortState(), {
        wrapper: wrapperWithParams('?sort=date:desc,title:asc')
      });
      act(() => {
        result.current.moveDown(1);
      });
      expect(result.current.sortState).toEqual([
        { field: 'date', order: 'desc' },
        { field: 'title', order: 'asc' }
      ]);
    });
  });

  describe('sortCount', () => {
    it('アクティブなソート件数を返す', () => {
      const { result } = renderHook(() => useSortState(), {
        wrapper: wrapperWithParams('?sort=date:desc,title:asc')
      });
      expect(result.current.sortCount).toBe(2);
    });

    it('空の場合は0を返す', () => {
      const { result } = renderHook(() => useSortState(), { wrapper });
      expect(result.current.sortCount).toBe(0);
    });
  });

  describe('clearSort', () => {
    it('全ソートをクリアする', () => {
      const { result } = renderHook(() => useSortState(), {
        wrapper: wrapperWithParams('?sort=date:desc,title:asc')
      });
      act(() => {
        result.current.clearSort();
      });
      expect(result.current.sortState).toEqual([]);
    });

    it('空の状態でクリアしても変化なし', () => {
      const { result } = renderHook(() => useSortState(), { wrapper });
      act(() => {
        result.current.clearSort();
      });
      expect(result.current.sortState).toEqual([]);
    });
  });

  // list 絞り込み中のみ候補に出す軸だが、VALID_FIELDS に無いと URL から復元できない
  it('listOrder を URL から復元できる', () => {
    const { result } = renderHook(() => useSortState(), {
      wrapper: wrapperWithParams('?sort=listOrder:asc')
    });
    expect(result.current.sortState).toEqual([{ field: 'listOrder', order: 'asc' }]);
  });
});
