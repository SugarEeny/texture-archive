import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useDiffPageSelection } from './useDiffPageSelection';
import type { DiffGroupPageRef } from '../../types/diffGroups';

const ref = (contentId: number, page: number): DiffGroupPageRef => ({ contentId, page });

describe('useDiffPageSelection', () => {
  it('toggle でページの選択を付け外しできる', () => {
    const { result } = renderHook(() => useDiffPageSelection());

    act(() => result.current.toggle(ref(1, 3)));
    expect(result.current.isSelected(ref(1, 3))).toBe(true);
    expect(result.current.count).toBe(1);

    act(() => result.current.toggle(ref(1, 3)));
    expect(result.current.isSelected(ref(1, 3))).toBe(false);
    expect(result.current.count).toBe(0);
  });

  it('clear で選択が 0 件になる', () => {
    const { result } = renderHook(() => useDiffPageSelection());

    act(() => result.current.toggle(ref(1, 1)));
    act(() => result.current.toggle(ref(1, 2)));
    act(() => result.current.clear());
    expect(result.current.count).toBe(0);
  });

  it('setMany でまとめて選択/解除できる', () => {
    const { result } = renderHook(() => useDiffPageSelection());

    act(() => result.current.setMany([ref(1, 1), ref(1, 2), ref(1, 3)], true));
    expect(result.current.count).toBe(3);

    act(() => result.current.setMany([ref(1, 2)], false));
    expect(result.current.count).toBe(2);
    expect(result.current.isSelected(ref(1, 2))).toBe(false);
    expect(result.current.isSelected(ref(1, 1))).toBe(true);
  });

  it('別 content の同じページ番号は独立して選択できる', () => {
    const { result } = renderHook(() => useDiffPageSelection());

    act(() => result.current.toggle(ref(1, 3)));
    expect(result.current.isSelected(ref(1, 3))).toBe(true);
    expect(result.current.isSelected(ref(2, 3))).toBe(false);

    act(() => result.current.toggle(ref(2, 3)));
    expect(result.current.isSelected(ref(1, 3))).toBe(true);
    expect(result.current.isSelected(ref(2, 3))).toBe(true);
    expect(result.current.count).toBe(2);
  });

  it('refs が選択順で返る', () => {
    const { result } = renderHook(() => useDiffPageSelection());

    act(() => result.current.toggle(ref(2, 5)));
    act(() => result.current.toggle(ref(1, 1)));
    act(() => result.current.toggle(ref(1, 9)));

    expect(result.current.refs).toEqual([ref(2, 5), ref(1, 1), ref(1, 9)]);
  });

  it('setMany で変化が無ければ selected も refs も同じ参照を返す', () => {
    const { result } = renderHook(() => useDiffPageSelection());

    act(() => result.current.toggle(ref(1, 2)));
    const selectedBefore = result.current.selected;
    const refsBefore = result.current.refs;

    act(() => result.current.setMany([ref(1, 2)], true));
    expect(result.current.selected).toBe(selectedBefore);
    expect(result.current.refs).toBe(refsBefore);

    act(() => result.current.setMany([ref(9, 9)], false));
    expect(result.current.selected).toBe(selectedBefore);
    expect(result.current.refs).toBe(refsBefore);
  });
});
