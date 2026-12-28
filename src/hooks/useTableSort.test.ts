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

  it('toggleSort でキーを指定すると昇順ソートされる', () => {
    const { result } = renderHook(() => useTableSort(data));
    act(() => result.current.toggleSort('name'));
    expect(result.current.sorted.map((d) => d.name)).toEqual(['Alice', 'Bob', 'Charlie']);
    expect(result.current.sortDir).toBe('asc');
  });

  it('同じキーで2回 toggleSort すると降順になる', () => {
    const { result } = renderHook(() => useTableSort(data));
    act(() => result.current.toggleSort('score'));
    act(() => result.current.toggleSort('score'));
    expect(result.current.sorted.map((d) => d.score)).toEqual([30, 20, 10]);
    expect(result.current.sortDir).toBe('desc');
  });

  it('別のキーに切り替えると昇順にリセットされる', () => {
    const { result } = renderHook(() => useTableSort(data));
    act(() => result.current.toggleSort('score'));
    act(() => result.current.toggleSort('score'));
    // score 降順の状態で name に切り替え
    act(() => result.current.toggleSort('name'));
    expect(result.current.sortKey).toBe('name');
    expect(result.current.sortDir).toBe('asc');
    expect(result.current.sorted[0].name).toBe('Alice');
  });

  it('数値フィールドを正しくソートする', () => {
    const { result } = renderHook(() => useTableSort(data));
    act(() => result.current.toggleSort('score'));
    expect(result.current.sorted.map((d) => d.score)).toEqual([10, 20, 30]);
  });

  it('null 値は末尾に配置される', () => {
    const withNull = [
      { name: 'Bob', icon: '/b.png' },
      { name: 'Alice', icon: null as string | null },
      { name: 'Charlie', icon: '/c.png' }
    ];
    const { result } = renderHook(() => useTableSort(withNull));
    act(() => result.current.toggleSort('icon'));
    const icons = result.current.sorted.map((d) => d.icon);
    expect(icons[icons.length - 1]).toBeNull();
  });

  it('元データを破壊しない（immutable）', () => {
    const original = [...data];
    const { result } = renderHook(() => useTableSort(data));
    act(() => result.current.toggleSort('name'));
    expect(data).toEqual(original);
  });
});
