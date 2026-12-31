import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useTagListControls } from './useTagListControls';
import type { TagOverviewItem } from '@/services/api';

const t = (
  id: number,
  title: string,
  categoryId: number | null,
  contentCount: number
): TagOverviewItem => ({
  id,
  title,
  categoryId,
  iconPath: null,
  adult: false,
  contentCount,
  thumbnails: []
});

const TAGS = [
  t(1, 'うみ', 1, 3),
  t(2, 'あおい', 2, 10),
  t(3, 'いぶき', null, 1),
  t(4, 'えん', 1, 7)
];

describe('useTagListControls', () => {
  it('既定は全件・元の順・storageKey は tags', () => {
    const { result } = renderHook(() => useTagListControls(TAGS));
    expect(result.current.rows.map((r) => r.id)).toEqual([1, 2, 3, 4]);
    expect(result.current.storageKey).toBe('tags');
  });

  it('ひらがなの検索でカタカナのタイトルが当たる', () => {
    const tags = [t(1, 'ファンタジー', null, 1), t(2, 'ねこ', null, 1)];
    const { result } = renderHook(() => useTagListControls(tags));
    act(() => result.current.setSearch('ふぁんた'));
    expect(result.current.rows.map((r) => r.id)).toEqual([1]);
  });

  it('検索はタイトルの部分一致（大文字小文字を区別しない）', () => {
    const tags = [t(1, 'Swim', null, 1), t(2, 'ねこ', null, 1)];
    const { result } = renderHook(() => useTagListControls(tags));
    act(() => result.current.setSearch('swi'));
    expect(result.current.rows.map((r) => r.id)).toEqual([1]);
    expect(result.current.storageKey).toBeUndefined();
  });

  it('カテゴリで絞る。null は未分類', () => {
    const { result } = renderHook(() => useTagListControls(TAGS));
    act(() => result.current.setCategoryId(1));
    expect(result.current.rows.map((r) => r.id)).toEqual([1, 4]);
    act(() => result.current.setCategoryId(null));
    expect(result.current.rows.map((r) => r.id)).toEqual([3]);
    act(() => result.current.setCategoryId(undefined));
    expect(result.current.rows).toHaveLength(4);
    expect(result.current.storageKey).toBe('tags');
  });

  it('カテゴリを絞っている間は storageKey を止める', () => {
    const { result } = renderHook(() => useTagListControls(TAGS));
    act(() => result.current.setCategoryId(2));
    expect(result.current.storageKey).toBeUndefined();
  });

  it('カテゴリ別の件数はタグ数で、検索・絞り込みに影響されない。total は全件数', () => {
    const { result } = renderHook(() => useTagListControls(TAGS));
    act(() => result.current.setSearch('あ'));
    expect(result.current.counts.get(1)).toBe(2);
    expect(result.current.counts.get(2)).toBe(1);
    expect(result.current.counts.get(null)).toBe(1);
    expect(result.current.total).toBe(4);
  });

  it('名前順（title）と作品数順（contentCount）を、選んだ向きで並べ替える', () => {
    const { result } = renderHook(() => useTagListControls(TAGS));
    act(() => result.current.setSort('contentCount', 'asc'));
    expect(result.current.rows.map((r) => r.id)).toEqual([3, 1, 4, 2]);
    act(() => result.current.setSort('contentCount', 'desc'));
    expect(result.current.rows.map((r) => r.id)).toEqual([2, 4, 1, 3]);
    act(() => result.current.setSort('title', 'asc'));
    expect(result.current.sortKey).toBe('title');
    expect(result.current.storageKey).toBeUndefined();
  });
});
