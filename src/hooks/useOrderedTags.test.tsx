import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, renderHook, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { TagDataContext } from '../contexts/TagDataContext';
import { FilterTagSection } from '../components/contents/filter/FilterTagSection';
import { PageMetaTagPicker } from '../components/viewer/PageMetaTagPicker';
import { TagTargetSelect } from '../components/inbox/tags/TagTargetSelect';
import { VariantTagSection } from '../components/add-purchase/VariantTagSection';
import type { TagDetail, TagSuggestion } from '../services/api';
import type { TagOrder } from '../types/tagOrder';
import { defaultFilterState } from '../types/ui';
import type { FileSlot } from '../utils/fileUtils';
import { useInterpolationRuleAddDialog } from './useInterpolationRuleAddDialog';
import { useParentTagPicker } from './useParentTagPicker';
import { useTagForm } from './useTagForm';
import { useTagFormState } from './useTagFormState';
import { useTagRemapDialog } from './useTagRemapDialog';

const setting = vi.hoisted(() => ({ order: 'usage' as TagOrder }));
vi.mock('../utils/tagOrderSettingStore', () => ({ useTagOrder: () => setting.order }));

const base = { categoryId: null, primaryParentTitle: null, parentIds: [], aliases: [] };
// サーバーが返す順（名前のコード順）とも、使用件数・登録順とも違う並びにしておく
const tags: TagSuggestion[] = [
  { ...base, id: 2, name: 'あか', usageCount: 1 },
  { ...base, id: 3, name: 'きいろ', usageCount: 9 },
  { ...base, id: 1, name: 'みどり', usageCount: 5 }
];
const details: TagDetail[] = tags.map((t) => ({ ...t, primaryParentId: null, adult: false }));
const from: TagDetail = { ...details[0], id: 99, name: '元のタグ' };

const EXPECTED: Record<TagOrder, string[]> = {
  usage: ['きいろ', 'みどり', 'あか'],
  name: ['あか', 'きいろ', 'みどり'],
  newest: ['きいろ', 'あか', 'みどり']
};
const ORDERS = Object.keys(EXPECTED) as TagOrder[];

const wrapper = ({ children }: { children: ReactNode }) => (
  <TagDataContext.Provider
    value={{
      allTags: tags,
      tagCategories: [],
      isLoaded: true,
      addTagLocal: vi.fn(),
      refresh: vi.fn()
    }}
  >
    {children}
  </TagDataContext.Provider>
);

const noop = async () => {};
const HOOKS: [string, () => readonly { name: string }[]][] = [
  ['作品の追加・編集のタグ欄', () => useTagForm(vi.fn()).tagSuggestions],
  ['新しいタグの親選び', () => useParentTagPicker(tags, []).suggestions],
  [
    'タグのマスタの親選び',
    () => useTagFormState({ categories: [], allTags: details, onSubmit: noop }).suggestions
  ],
  [
    'タグの統合・分割の引き継ぎ先',
    () =>
      useTagRemapDialog({
        fromTag: from,
        categories: [],
        allTags: details,
        onPreview: vi.fn(),
        onApply: noop,
        onDone: vi.fn()
      }).suggestions
  ],
  [
    '補間ルール',
    () => useInterpolationRuleAddDialog({ onAdd: vi.fn(), onDone: vi.fn() }).suggestions
  ]
];

/** 画面に並んでいるタグの名前を、出ている順に返す（「+ 」などの記号は落とす） */
const shownNames = () =>
  [...screen.queryAllByRole('button'), ...screen.queryAllByRole('option')]
    .map((el) => el.textContent.replace(/^\+ /, ''))
    .filter((text) => tags.some((t) => t.name === text));

beforeEach(() => {
  setting.order = 'usage';
});

describe('タグの候補は設定の並び順で出る', () => {
  describe.each(ORDERS)('%s', (order) => {
    beforeEach(() => {
      setting.order = order;
    });

    it.each(HOOKS)('%s', (_label, useSuggestions) => {
      const { result } = renderHook(useSuggestions, { wrapper });
      expect(result.current.map((t) => t.name)).toEqual(EXPECTED[order]);
    });

    it('作品一覧の絞り込み', () => {
      render(
        <FilterTagSection
          filter={defaultFilterState}
          onFilterChange={vi.fn()}
          allTags={tags}
          tagCategories={[]}
        />,
        { wrapper }
      );
      expect(shownNames()).toEqual(EXPECTED[order]);
    });

    it('ビューアーのページ情報', () => {
      render(<PageMetaTagPicker tags={[]} onAdd={vi.fn()} onRemove={vi.fn()} />, { wrapper });
      expect(shownNames()).toEqual(EXPECTED[order]);
    });

    it('バリアントのタグ欄', () => {
      render(
        <VariantTagSection
          slot={{ id: 'v1', tags: [] } as unknown as FileSlot}
          allTags={tags}
          tagCategories={[]}
          mainTags={[]}
          onUpdate={vi.fn()}
        />,
        { wrapper }
      );
      expect(shownNames()).toEqual(EXPECTED[order]);
    });

    it('取り込みのタグのまとめ先', async () => {
      render(
        <TagTargetSelect label='まとめ先' selected={null} options={tags} onSelect={vi.fn()} />,
        { wrapper }
      );
      await userEvent.click(screen.getByRole('combobox', { name: 'まとめ先' }));
      expect(shownNames()).toEqual(EXPECTED[order]);
    });
  });
});
