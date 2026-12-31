import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { FilterTagSection } from './FilterTagSection';
import type { TagSuggestion } from '../../../services/api';
import { defaultFilterState } from '../../../types/ui';
import type { FilterState } from '../../../types/ui';

vi.mock('../../../services/api', () => ({
  api: {
    getTagSuggestions: vi.fn().mockResolvedValue([]),
    getTagCategories: vi.fn().mockResolvedValue([])
  }
}));

// フィルタ項目が増えるたびに手組みが壊れるので既定値を使う
const emptyFilter: FilterState = { ...defaultFilterState };

const tag1: TagSuggestion = {
  id: 1,
  name: '漫画',
  categoryId: null,
  parentIds: [],
  usageCount: 5,
  aliases: [],
  primaryParentTitle: null
};
const tag2: TagSuggestion = {
  id: 2,
  name: 'ゲーム',
  categoryId: null,
  parentIds: [],
  usageCount: 3,
  aliases: [],
  primaryParentTitle: null
};
const tag3: TagSuggestion = {
  id: 3,
  name: 'SF',
  categoryId: 10,
  parentIds: [],
  usageCount: 2,
  aliases: [],
  primaryParentTitle: null
};
const tag4: TagSuggestion = {
  id: 4,
  name: 'ファンタジー',
  categoryId: 20,
  parentIds: [],
  usageCount: 1,
  aliases: [],
  primaryParentTitle: null
};
const tagCategories = [
  { id: 10, name: 'ジャンル', autoSplit: false },
  { id: 20, name: 'テーマ', autoSplit: false }
];

describe('FilterTagSection', () => {
  let onFilterChange: (partial: Partial<FilterState>) => void;

  beforeEach(() => {
    onFilterChange = vi.fn();
  });

  // --- 検索 input ---

  it('タグ検索 input が表示される', () => {
    render(
      <FilterTagSection
        filter={emptyFilter}
        onFilterChange={onFilterChange}
        allTags={[tag1, tag2]}
        tagCategories={[]}
      />
    );
    expect(screen.getByPlaceholderText('タグを検索')).toBeInTheDocument();
  });

  it('タグ検索 input に入力するとタグ候補が絞り込まれる', async () => {
    render(
      <FilterTagSection
        filter={emptyFilter}
        onFilterChange={onFilterChange}
        allTags={[tag1, tag2]}
        tagCategories={[]}
      />
    );
    await userEvent.type(screen.getByPlaceholderText('タグを検索'), '漫画');
    expect(screen.getByText('漫画')).toBeInTheDocument();
    expect(screen.queryByText('ゲーム')).not.toBeInTheDocument();
  });

  // --- モード切替ボタン ---

  it('「含む」切替ボタンが表示される', () => {
    render(
      <FilterTagSection
        filter={emptyFilter}
        onFilterChange={onFilterChange}
        allTags={[]}
        tagCategories={[]}
      />
    );
    expect(screen.getByRole('radio', { name: '含む' })).toBeInTheDocument();
  });

  it('「除外」切替ボタンが表示される', () => {
    render(
      <FilterTagSection
        filter={emptyFilter}
        onFilterChange={onFilterChange}
        allTags={[]}
        tagCategories={[]}
      />
    );
    expect(screen.getByRole('radio', { name: '除外' })).toBeInTheDocument();
  });

  it('デフォルトは「含む」モード（含む ボタンが aria-checked=true）', () => {
    render(
      <FilterTagSection
        filter={emptyFilter}
        onFilterChange={onFilterChange}
        allTags={[]}
        tagCategories={[]}
      />
    );
    expect(screen.getByRole('radio', { name: '含む' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: '除外' })).toHaveAttribute('aria-checked', 'false');
  });

  it('「除外」ボタンクリックで activeMode が exclude に切り替わる', async () => {
    render(
      <FilterTagSection
        filter={emptyFilter}
        onFilterChange={onFilterChange}
        allTags={[]}
        tagCategories={[]}
      />
    );
    await userEvent.click(screen.getByRole('radio', { name: '除外' }));
    expect(screen.getByRole('radio', { name: '除外' })).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByRole('radio', { name: '含む' })).toHaveAttribute('aria-checked', 'false');
  });

  it('「含む」ボタンクリックで activeMode が include に戻る', async () => {
    render(
      <FilterTagSection
        filter={emptyFilter}
        onFilterChange={onFilterChange}
        allTags={[]}
        tagCategories={[]}
      />
    );
    await userEvent.click(screen.getByRole('radio', { name: '除外' }));
    await userEvent.click(screen.getByRole('radio', { name: '含む' }));
    expect(screen.getByRole('radio', { name: '含む' })).toHaveAttribute('aria-checked', 'true');
  });

  // --- activeMode によるタグクリック動作 ---

  it('含む モードでタグをクリックすると includeTags に追加', async () => {
    render(
      <FilterTagSection
        filter={emptyFilter}
        onFilterChange={onFilterChange}
        allTags={[tag1]}
        tagCategories={[]}
      />
    );
    await userEvent.click(screen.getByText('漫画'));
    expect(onFilterChange).toHaveBeenCalledWith(
      expect.objectContaining({ includeTags: [tag1.id] })
    );
  });

  it('除外 モードでタグをクリックすると excludeTags に追加', async () => {
    render(
      <FilterTagSection
        filter={emptyFilter}
        onFilterChange={onFilterChange}
        allTags={[tag1]}
        tagCategories={[]}
      />
    );
    await userEvent.click(screen.getByRole('radio', { name: '除外' }));
    await userEvent.click(screen.getByText('漫画'));
    expect(onFilterChange).toHaveBeenCalledWith(
      expect.objectContaining({ excludeTags: [tag1.id] })
    );
  });

  it('除外 モードで include 済みタグをクリックすると excludeTags に移動し includeTags から削除', async () => {
    const filter: FilterState = { ...emptyFilter, includeTags: [tag1.id] };
    render(
      <FilterTagSection
        filter={filter}
        onFilterChange={onFilterChange}
        allTags={[tag1]}
        tagCategories={[]}
      />
    );
    await userEvent.click(screen.getByRole('radio', { name: '除外' }));
    const allManga = screen.getAllByText('漫画');
    const suggestionBtn = allManga.map((el) => el.closest('button[data-variant]')).find(Boolean);
    await userEvent.click(suggestionBtn!);
    expect(onFilterChange).toHaveBeenCalledWith(
      expect.objectContaining({ excludeTags: [tag1.id], includeTags: [] })
    );
  });

  it('含む モードで include 済みタグをクリックすると includeTags から削除（循環しない）', async () => {
    const filter: FilterState = { ...emptyFilter, includeTags: [tag1.id] };
    render(
      <FilterTagSection
        filter={filter}
        onFilterChange={onFilterChange}
        allTags={[tag1]}
        tagCategories={[]}
      />
    );
    const allManga = screen.getAllByText('漫画');
    const suggestionBtn = allManga.map((el) => el.closest('button[data-variant]')).find(Boolean);
    await userEvent.click(suggestionBtn!);
    expect(onFilterChange).toHaveBeenCalledWith(expect.objectContaining({ includeTags: [] }));
    expect(onFilterChange).not.toHaveBeenCalledWith(
      expect.objectContaining({ excludeTags: [tag1.id] })
    );
  });

  // --- カテゴリーフィルター ---

  it('カテゴリー未選択（全て）時は全タグを表示する', () => {
    render(
      <FilterTagSection
        filter={emptyFilter}
        onFilterChange={onFilterChange}
        allTags={[tag1, tag3, tag4]}
        tagCategories={tagCategories}
      />
    );
    expect(screen.getByText('漫画')).toBeInTheDocument();
    expect(screen.getByText('SF')).toBeInTheDocument();
    expect(screen.getByText('ファンタジー')).toBeInTheDocument();
  });

  it('カテゴリータブをクリックするとそのカテゴリーのタグのみ表示される', async () => {
    render(
      <FilterTagSection
        filter={emptyFilter}
        onFilterChange={onFilterChange}
        allTags={[tag1, tag3, tag4]}
        tagCategories={tagCategories}
      />
    );
    await userEvent.click(screen.getByRole('button', { name: 'ジャンル' }));
    expect(screen.getByText('SF')).toBeInTheDocument();
    expect(screen.queryByText('漫画')).not.toBeInTheDocument();
    expect(screen.queryByText('ファンタジー')).not.toBeInTheDocument();
  });

  it('未分類タブをクリックすると categoryId=null のタグのみ表示される', async () => {
    render(
      <FilterTagSection
        filter={emptyFilter}
        onFilterChange={onFilterChange}
        allTags={[tag1, tag2, tag3]}
        tagCategories={tagCategories}
      />
    );
    await userEvent.click(screen.getByRole('button', { name: '未分類' }));
    expect(screen.getByText('漫画')).toBeInTheDocument();
    expect(screen.getByText('ゲーム')).toBeInTheDocument();
    expect(screen.queryByText('SF')).not.toBeInTheDocument();
  });

  it('カテゴリーと検索テキストを組み合わせてフィルターできる', async () => {
    render(
      <FilterTagSection
        filter={emptyFilter}
        onFilterChange={onFilterChange}
        allTags={[tag1, tag3, tag4]}
        tagCategories={tagCategories}
      />
    );
    await userEvent.click(screen.getByRole('button', { name: 'ジャンル' }));
    await userEvent.type(screen.getByPlaceholderText('タグを検索'), 'SF');
    expect(screen.getByText('SF')).toBeInTheDocument();
    expect(screen.queryByText('漫画')).not.toBeInTheDocument();
    expect(screen.queryByText('ファンタジー')).not.toBeInTheDocument();
  });
});
