import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useTableSort } from './useTableSort';

describe('useTableSort', () => {
  const data = [
    { name: 'Charlie', score: 30 },
    { name: 'Alice', score: 10 },
    { name: 'Bob', score: 20 }
  ];

  it('初期状態ではデータがそのまま返る', () => {
    const { result } = renderHook(() => useTableSort(data));
    expect(result.current.sorted).toEqual(data);
    expect(result.current.sortKey).toBeNull();
  });

  it('昇順で並べ替える', () => {
    const { result } = renderHook(() => useTableSort(data));
    act(() => result.current.setSort('name', 'asc'));
    expect(result.current.sorted.map((d) => d.name)).toEqual(['Alice', 'Bob', 'Charlie']);
    expect(result.current.sortDir).toBe('asc');
  });

  it('setSort は項目と向きをまとめて決める。null はどちらの向きでも末尾', () => {
    const rows = [{ n: 2 }, { n: null }, { n: 3 }, { n: 1 }];
    const { result } = renderHook(() => useTableSort(rows));
    act(() => result.current.setSort('n', 'desc'));
    expect(result.current.sorted.map((d) => d.n)).toEqual([3, 2, 1, null]);
    expect(result.current.sortDir).toBe('desc');
    act(() => result.current.setSort('n', 'asc'));
    expect(result.current.sorted.map((d) => d.n)).toEqual([1, 2, 3, null]);
  });

  it('数値フィールドを正しくソートする', () => {
    const { result } = renderHook(() => useTableSort(data));
    act(() => result.current.setSort('score', 'asc'));
    expect(result.current.sorted.map((d) => d.score)).toEqual([10, 20, 30]);
  });

  it('null 値は末尾に配置される', () => {
    const withNull = [
      { name: 'Bob', icon: '/b.png' },
      { name: 'Alice', icon: null as string | null },
      { name: 'Charlie', icon: '/c.png' }
    ];
    const { result } = renderHook(() => useTableSort(withNull));
    act(() => result.current.setSort('icon', 'asc'));
    const icons = result.current.sorted.map((d) => d.icon);
    expect(icons[icons.length - 1]).toBeNull();
  });

  it('元データを破壊しない（immutable）', () => {
    const original = [...data];
    const { result } = renderHook(() => useTableSort(data));
    act(() => result.current.setSort('name', 'asc'));
    expect(data).toEqual(original);
  });
});
