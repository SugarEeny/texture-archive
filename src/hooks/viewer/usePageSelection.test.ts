import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { usePageSelection } from './usePageSelection';

describe('usePageSelection', () => {
  it('toggle でページの選択を付け外しできる', () => {
    const { result } = renderHook(() => usePageSelection(10));

    act(() => result.current.toggle(3));
    expect(result.current.isSelected(3)).toBe(true);
    expect(result.current.count).toBe(1);

    act(() => result.current.toggle(3));
    expect(result.current.isSelected(3)).toBe(false);
    expect(result.current.count).toBe(0);
  });

  it('selectAll で totalPages 件すべてが選択される', () => {
    const { result } = renderHook(() => usePageSelection(5));

    act(() => result.current.selectAll());
    expect(result.current.count).toBe(5);
    expect([...result.current.selected].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5]);
  });

  it('clear で選択が 0 件になる', () => {
    const { result } = renderHook(() => usePageSelection(5));

    act(() => result.current.selectAll());
    act(() => result.current.clear());
    expect(result.current.count).toBe(0);
  });

  it('selectRange は from > to のとき入れ替えて選択する', () => {
    const { result } = renderHook(() => usePageSelection(10));

    act(() => result.current.selectRange(5, 2));
    expect([...result.current.selected].sort((a, b) => a - b)).toEqual([2, 3, 4, 5]);
  });

  it('selectRange は範囲外を 1..totalPages へクランプする', () => {
    const { result } = renderHook(() => usePageSelection(5));

    act(() => result.current.selectRange(-3, 8));
    expect([...result.current.selected].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5]);
  });

  it('selectRange は既存の選択との和集合になる（置き換えない）', () => {
    const { result } = renderHook(() => usePageSelection(10));

    act(() => result.current.toggle(9));
    act(() => result.current.selectRange(1, 3));
    expect([...result.current.selected].sort((a, b) => a - b)).toEqual([1, 2, 3, 9]);
  });

  it('selectRange はクランプ後に範囲が空なら何もしない', () => {
    const { result } = renderHook(() => usePageSelection(5));

    act(() => result.current.toggle(2));
    act(() => result.current.selectRange(8, 9));
    expect([...result.current.selected].sort((a, b) => a - b)).toEqual([2]);
  });

  it('setMany(pages, true) は既存の選択との和集合になる', () => {
    const { result } = renderHook(() => usePageSelection(10));

    act(() => result.current.toggle(9));
    act(() => result.current.setMany([2, 4, 5], true));
    expect([...result.current.selected].sort((a, b) => a - b)).toEqual([2, 4, 5, 9]);
  });

  it('setMany(pages, false) は該当ページだけ外し、他は残す', () => {
    const { result } = renderHook(() => usePageSelection(10));

    act(() => result.current.selectAll());
    act(() => result.current.setMany([2, 4], false));
    expect([...result.current.selected].sort((a, b) => a - b)).toEqual([1, 3, 5, 6, 7, 8, 9, 10]);
  });

  // スイープ中はセルを跨ぐたびに呼ばれるので、変化が無い呼び出しで再レンダーを起こさない
  it('setMany で変化が無ければ同じ Set 参照を返す', () => {
    const { result } = renderHook(() => usePageSelection(10));

    act(() => result.current.toggle(2));
    const before = result.current.selected;
    act(() => result.current.setMany([2], true));
    expect(result.current.selected).toBe(before);
    act(() => result.current.setMany([7], false));
    expect(result.current.selected).toBe(before);
  });

  it('count と isSelected が selected と整合する', () => {
    const { result } = renderHook(() => usePageSelection(5));

    act(() => result.current.toggle(2));
    act(() => result.current.toggle(4));
    expect(result.current.count).toBe(result.current.selected.size);
    expect(result.current.isSelected(2)).toBe(true);
    expect(result.current.isSelected(3)).toBe(false);
  });
});
