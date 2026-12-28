import { describe, expect, it } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { usePublisherSelection } from './usePublisherSelection';

const rows = (...ids: number[]) => ids.map((profileId) => ({ profileId }));

describe('usePublisherSelection', () => {
  it('最初は選択モードではない', () => {
    const { result } = renderHook(() => usePublisherSelection(rows(1, 2)));
    expect(result.current.selectionMode).toBe(false);
    expect(result.current.selectedCount).toBe(0);
  });

  it('入ると 0 件でも選択モード、出ると選択も消える', () => {
    const { result } = renderHook(() => usePublisherSelection(rows(1, 2)));
    act(() => result.current.enter());
    expect(result.current.selectionMode).toBe(true);
    act(() => result.current.toggle(1));
    act(() => result.current.exit());
    expect(result.current.selectionMode).toBe(false);
    expect(result.current.selectedCount).toBe(0);
  });

  it('トグルで選び、もう一度で外す', () => {
    const { result } = renderHook(() => usePublisherSelection(rows(1, 2)));
    act(() => result.current.toggle(2));
    expect(result.current.isSelected(2)).toBe(true);
    act(() => result.current.toggle(2));
    expect(result.current.isSelected(2)).toBe(false);
  });

  it('すべて選択は表示中の行だけ、解除で全部外れる（モードは残る）', () => {
    const { result } = renderHook(() => usePublisherSelection(rows(1, 2, 3)));
    act(() => result.current.enter());
    act(() => result.current.selectAll());
    expect([...result.current.selectedIds].sort()).toEqual([1, 2, 3]);
    act(() => result.current.clearSelection());
    expect(result.current.selectedCount).toBe(0);
    expect(result.current.selectionMode).toBe(true);
  });

  it('表示中の行から消えた id は選択に数えない', () => {
    const { result, rerender } = renderHook(({ items }) => usePublisherSelection(items), {
      initialProps: { items: rows(1, 2, 3) }
    });
    act(() => result.current.selectAll());
    rerender({ items: rows(1, 3) });
    expect([...result.current.selectedIds].sort()).toEqual([1, 3]);
    expect(result.current.selectedCount).toBe(2);
  });
});
