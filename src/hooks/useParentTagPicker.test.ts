import { describe, it, expect } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useParentTagPicker } from './useParentTagPicker';
import type { TagCategory, TagSuggestion } from '../services/api';

const categories: TagCategory[] = [{ id: 10, name: '季節', autoSplit: false }];

function tag(id: number, name: string, overrides: Partial<TagSuggestion> = {}): TagSuggestion {
  return {
    id,
    name,
    categoryId: null,
    primaryParentTitle: null,
    parentIds: [],
    aliases: [],
    usageCount: 0,
    ...overrides
  };
}

const allTags = [
  tag(1, '風景', { usageCount: 2 }),
  tag(2, 'サクラ', { categoryId: 10, usageCount: 5, aliases: ['チェリー'] }),
  tag(3, '紅葉', { categoryId: 10, usageCount: 9 })
];

const setup = () => renderHook(() => useParentTagPicker(allTags, categories));
const names = (tags: { name: string }[]) => tags.map((t) => t.name);

describe('useParentTagPicker', () => {
  it('何も入力しなくても全タグを使用数の多い順に出す', () => {
    const { result } = setup();
    expect(names(result.current.suggestions)).toEqual(['紅葉', 'サクラ', '風景']);
  });

  it('カテゴリの選択肢は「全て」「未分類」に続けて並ぶ', () => {
    const { result } = setup();
    expect(names(result.current.categoryItems)).toEqual(['全て', '未分類', '季節']);
  });

  it('カテゴリで絞り込める（未分類は null）', () => {
    const { result } = setup();
    act(() => result.current.setSelectedCategoryId(10));
    expect(names(result.current.suggestions)).toEqual(['紅葉', 'サクラ']);
    act(() => result.current.setSelectedCategoryId(null));
    expect(names(result.current.suggestions)).toEqual(['風景']);
  });

  it('名前はかなを区別せず、別名でも絞り込める', () => {
    const { result } = setup();
    act(() => result.current.setFilterText('さくら'));
    expect(names(result.current.suggestions)).toEqual(['サクラ']);
    act(() => result.current.setFilterText('チェリー'));
    expect(names(result.current.suggestions)).toEqual(['サクラ']);
  });

  it('選んだタグは候補から消えて選択済みに選んだ順で並び、絞り込みの文字は消える', () => {
    const { result } = setup();
    act(() => result.current.setFilterText('風'));
    act(() => result.current.addParent(allTags[0]));
    act(() => result.current.addParent(allTags[2]));
    expect(names(result.current.parents)).toEqual(['風景', '紅葉']);
    expect(names(result.current.suggestions)).toEqual(['サクラ']);
    expect(result.current.filterText).toBe('');
  });

  it('外したタグは候補へ戻る', () => {
    const { result } = setup();
    act(() => result.current.addParent(allTags[0]));
    act(() => result.current.addParent(allTags[2]));
    act(() => result.current.removeParent(0));
    expect(names(result.current.parents)).toEqual(['紅葉']);
    expect(names(result.current.suggestions)).toEqual(['サクラ', '風景']);
  });
});
