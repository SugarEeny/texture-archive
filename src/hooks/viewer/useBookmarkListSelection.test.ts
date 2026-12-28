import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useBookmarkListSelection } from './useBookmarkListSelection';
import type { BookmarkEntry } from '../../components/viewer/list/bookmarkEntry';

function entry(id: number): BookmarkEntry {
  return {
    id,
    bookmark: {
      id,
      fileIndex: 0,
      positionStart: id,
      positionEnd: null,
      comment: null,
      createdAt: ''
    },
    kind: 'image',
    label: `p.${id}`,
    detailLabel: `p.${id}`,
    gotoLabel: '',
    thumbUrl: '',
    isRange: false,
    isWholeTrack: false,
    position: id,
    positionEnd: null,
    score: null,
    tags: [],
    comment: null,
    hasAnnotation: false
  };
}

describe('useBookmarkListSelection', () => {
  it('初期は未選択・シートも閉じている', () => {
    const { result } = renderHook(() => useBookmarkListSelection([entry(1), entry(2)]));
    expect(result.current.selected).toBeNull();
    expect(result.current.selectedId).toBeNull();
    expect(result.current.sheetOpen).toBe(false);
  });

  it('select(id, { sheet: true }) で選択しシートが開く', () => {
    const { result } = renderHook(() => useBookmarkListSelection([entry(1), entry(2)]));
    act(() => result.current.select(2, { sheet: true }));
    expect(result.current.selected?.id).toBe(2);
    expect(result.current.sheetOpen).toBe(true);
  });

  it('select(id, { sheet: false }) ではシートが開かない', () => {
    const { result } = renderHook(() => useBookmarkListSelection([entry(1), entry(2)]));
    act(() => result.current.select(2, { sheet: false }));
    expect(result.current.selected?.id).toBe(2);
    expect(result.current.sheetOpen).toBe(false);
  });

  it('jumpTo(id) は選ぶだけでシートを開かない', () => {
    const { result } = renderHook(() => useBookmarkListSelection([entry(1), entry(2)]));
    act(() => result.current.jumpTo(1));
    expect(result.current.selected?.id).toBe(1);
    expect(result.current.sheetOpen).toBe(false);
  });

  it('選択中の id が entries から消えたら selected は null・シートも閉じた扱い', () => {
    const { result, rerender } = renderHook(({ list }) => useBookmarkListSelection(list), {
      initialProps: { list: [entry(1), entry(2)] }
    });
    act(() => result.current.select(2, { sheet: true }));
    rerender({ list: [entry(1)] });
    expect(result.current.selected).toBeNull();
    expect(result.current.selectedId).toBeNull();
    expect(result.current.sheetOpen).toBe(false);
  });

  it('消えた行と同じ id が戻れば引き直しで再び選択扱いになる（状態は消さない）', () => {
    const { result, rerender } = renderHook(({ list }) => useBookmarkListSelection(list), {
      initialProps: { list: [entry(1), entry(2)] }
    });
    act(() => result.current.select(2, { sheet: false }));
    rerender({ list: [entry(1)] });
    expect(result.current.selected).toBeNull();
    rerender({ list: [entry(1), entry(2)] });
    expect(result.current.selected?.id).toBe(2);
  });

  it('シートを閉じても選択は残る', () => {
    const { result } = renderHook(() => useBookmarkListSelection([entry(1), entry(2)]));
    act(() => result.current.select(2, { sheet: true }));
    act(() => result.current.closeSheet());
    expect(result.current.sheetOpen).toBe(false);
    expect(result.current.selected?.id).toBe(2);
  });

  it('select は entries の最新の中身を返す（評価更新など）', () => {
    const { result, rerender } = renderHook(({ list }) => useBookmarkListSelection(list), {
      initialProps: { list: [entry(1)] }
    });
    act(() => result.current.select(1, { sheet: false }));
    rerender({ list: [{ ...entry(1), score: 5 }] });
    expect(result.current.selected?.score).toBe(5);
  });
});
