import { describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import type { TagSuggestion } from '../../../services/api';
import { useTagSplit } from './useTagSplit';

const COSTUME = 9;
const tag = (id: number, name: string, categoryId: number | null = null) =>
  ({
    id,
    name,
    categoryId,
    primaryParentTitle: null,
    aliases: [] as string[]
  }) as unknown as TagSuggestion;
const TAGS = [tag(1, 'キャラA'), tag(2, '制服', COSTUME)];
const CATEGORIES = [
  { id: 1, name: '属性', autoSplit: false },
  { id: COSTUME, name: '衣装', autoSplit: true }
];

const setup = (names: string[], bulk = false, categories = CATEGORIES) =>
  renderHook(() => useTagSplit({ names, bulk, tags: TAGS, categories })).result;

describe('useTagSplit（1 つのタグ）', () => {
  it('分けられない名前は、理由を返して送れない', () => {
    const result = setup(['学園']);
    expect(result.current.request).toBeNull();
    expect(result.current.problem).toContain('の形');
  });

  it('括弧の中の新しいタグは、分けるカテゴリーを選んだ状態で始まる。キャラが登録済みなら確かめるだけ', () => {
    const { innerOptions, request, isReady } = setup(['キャラA(私服)']).current;
    expect(innerOptions).toEqual({ categoryId: COSTUME, adult: false });
    expect(request?.newTags).toEqual([{ name: '私服', categoryId: COSTUME, adult: false }]);
    expect(isReady).toBe(true);
    expect(setup(['キャラB(私服)']).current.isReady).toBe(false);
  });

  it('分けるカテゴリーが複数あれば、どれかを決めない', () => {
    const two = [...CATEGORIES, { id: 10, name: '髪型', autoSplit: true }];
    expect(setup(['キャラA(私服)'], false, two).current.innerOptions.categoryId).toBeNull();
  });

  it('括弧の中の新しいタグは、分けるカテゴリーにするまで送れない', () => {
    const result = setup(['キャラA(私服)']);
    act(() => result.current.setInnerOptions({ categoryId: 1, adult: true }));
    expect(result.current.request).toBeNull();
    expect(result.current.problem).toContain('「キャラと分けて付ける」');
    act(() => result.current.setInnerOptions({ categoryId: COSTUME, adult: true }));
    expect(result.current.problem).toBeNull();
    expect(result.current.request).toEqual({
      splits: [{ name: 'キャラA(私服)', tagIds: [1], newNames: ['私服'] }],
      newTags: [{ name: '私服', categoryId: COSTUME, adult: true }]
    });
  });
});

describe('useTagSplit（まとめて）', () => {
  it('分けられるものだけを送り、括弧の外と中の設定を付ける。作る名前も数える対象に足す', () => {
    const result = setup(['キャラB(私服)', '学園'], true);
    expect(result.current.request).toBeNull();
    act(() => {
      result.current.setBaseOptions({ categoryId: 1, adult: false });
      result.current.setInnerOptions({ categoryId: COSTUME, adult: true });
    });
    expect(result.current.request).toEqual({
      splits: [{ name: 'キャラB(私服)', tagIds: [], newNames: ['キャラB', '私服'] }],
      newTags: [
        { name: 'キャラB', categoryId: 1, adult: false },
        { name: '私服', categoryId: COSTUME, adult: true }
      ]
    });
    expect(result.current.plan.skipped).toHaveLength(1);
    expect(result.current.affectedNames).toEqual(['キャラB(私服)', 'キャラB', '私服']);
  });

  it('分けられるものが 1 つも無ければ送れない', () => {
    const result = setup(['学園'], true);
    expect(result.current.request).toBeNull();
    expect(result.current.affectedNames).toEqual([]);
  });
});
