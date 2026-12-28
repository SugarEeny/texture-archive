import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { TagCandidatePanel } from './TagCandidatePanel';
import type { TagSuggestion } from '../../services/api';
import type { TagCategoryItem } from '../common/TagCategoryBrowser';

const categories: TagCategoryItem[] = [
  { id: undefined, name: '全て' },
  { id: null, name: '未分類' },
  { id: 1, name: 'ジャンル' }
];

const suggestions: TagSuggestion[] = [
  {
    id: 1,
    name: 'SF',
    categoryId: 1,
    primaryParentTitle: 'ジャンル',
    parentIds: [],
    usageCount: 10,
    aliases: []
  },
  {
    id: 2,
    name: '百合',
    categoryId: 1,
    primaryParentTitle: 'ジャンル',
    parentIds: [],
    usageCount: 5,
    aliases: []
  },
  {
    id: 3,
    name: '未分類タグ',
    categoryId: null,
    primaryParentTitle: null,
    parentIds: [],
    usageCount: 1,
    aliases: []
  }
];

const defaultProps = {
  categories,
  suggestions,
  selectedCategoryId: undefined as number | null | undefined,
  onCategoryChange: vi.fn(),
  onTagClick: vi.fn(),
  filterText: '',
  onFilterChange: vi.fn()
};

describe('TagCandidatePanel', () => {
  it('カテゴリタブが表示される', () => {
    render(<TagCandidatePanel {...defaultProps} />);
    expect(screen.getByText('全て')).toBeInTheDocument();
    expect(screen.getByText('未分類')).toBeInTheDocument();
    expect(screen.getByText('ジャンル')).toBeInTheDocument();
  });

  it('タグ一覧が表示される', () => {
    render(<TagCandidatePanel {...defaultProps} />);
    expect(screen.getByText('+ SF (ジャンル)')).toBeInTheDocument();
    expect(screen.getByText('+ 百合 (ジャンル)')).toBeInTheDocument();
  });

  it('タグをクリックすると onTagClick が呼ばれる', () => {
    const onTagClick = vi.fn();
    render(<TagCandidatePanel {...defaultProps} onTagClick={onTagClick} />);
    fireEvent.click(screen.getByText('+ SF (ジャンル)'));
    expect(onTagClick).toHaveBeenCalledWith(suggestions[0]);
  });

  it('カテゴリタブをクリックすると onCategoryChange が呼ばれる', () => {
    const onCategoryChange = vi.fn();
    render(<TagCandidatePanel {...defaultProps} onCategoryChange={onCategoryChange} />);
    fireEvent.click(screen.getByText('ジャンル'));
    expect(onCategoryChange).toHaveBeenCalledWith(1);
  });

  it('フッターの入力フィールドが表示される', () => {
    render(<TagCandidatePanel {...defaultProps} />);
    expect(screen.getByPlaceholderText('タグ名で絞り込む...')).toBeInTheDocument();
  });

  it('フッター入力値が filterText に反映される', () => {
    render(<TagCandidatePanel {...defaultProps} filterText='SF' />);
    const input = screen.getByPlaceholderText('タグ名で絞り込む...');
    expect((input as HTMLInputElement).value).toBe('SF');
  });

  it('フッター入力変更で onFilterChange が呼ばれる', () => {
    const onFilterChange = vi.fn();
    render(<TagCandidatePanel {...defaultProps} onFilterChange={onFilterChange} />);
    const input = screen.getByPlaceholderText('タグ名で絞り込む...');
    fireEvent.change(input, { target: { value: '百合' } });
    expect(onFilterChange).toHaveBeenCalledWith('百合');
  });

  it('フッター入力で onFilterKeyDown が呼ばれる', () => {
    const onFilterKeyDown = vi.fn();
    render(<TagCandidatePanel {...defaultProps} onFilterKeyDown={onFilterKeyDown} />);
    const input = screen.getByPlaceholderText('タグ名で絞り込む...');
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(onFilterKeyDown).toHaveBeenCalled();
  });

  it('suggestions が空のとき emptyText が表示される', () => {
    render(
      <TagCandidatePanel {...defaultProps} suggestions={[]} emptyText='タグが見つかりません' />
    );
    expect(screen.getByText('タグが見つかりません')).toBeInTheDocument();
  });

  it('tagPrefix なしで表示される', () => {
    render(<TagCandidatePanel {...defaultProps} tagPrefix='' />);
    expect(screen.getByText('SF (ジャンル)')).toBeInTheDocument();
  });

  it('左ボタンクリックで前のカテゴリーが選択される', () => {
    const onCategoryChange = vi.fn();
    render(
      <TagCandidatePanel
        {...defaultProps}
        onCategoryChange={onCategoryChange}
        selectedCategoryId={1}
      />
    );
    fireEvent.click(screen.getByLabelText('左にスクロール'));
    expect(onCategoryChange).toHaveBeenCalledWith(null);
  });

  it('右ボタンクリックで次のカテゴリーが選択される', () => {
    const onCategoryChange = vi.fn();
    render(
      <TagCandidatePanel
        {...defaultProps}
        onCategoryChange={onCategoryChange}
        selectedCategoryId={undefined}
      />
    );
    fireEvent.click(screen.getByLabelText('右にスクロール'));
    expect(onCategoryChange).toHaveBeenCalledWith(null);
  });

  it('先頭カテゴリー選択時に左ボタンを押しても変化しない', () => {
    const onCategoryChange = vi.fn();
    render(
      <TagCandidatePanel
        {...defaultProps}
        onCategoryChange={onCategoryChange}
        selectedCategoryId={undefined}
      />
    );
    fireEvent.click(screen.getByLabelText('左にスクロール'));
    expect(onCategoryChange).toHaveBeenCalledWith(undefined);
  });

  it('末尾カテゴリー選択時に右ボタンを押しても変化しない', () => {
    const onCategoryChange = vi.fn();
    render(
      <TagCandidatePanel
        {...defaultProps}
        onCategoryChange={onCategoryChange}
        selectedCategoryId={1}
      />
    );
    fireEvent.click(screen.getByLabelText('右にスクロール'));
    expect(onCategoryChange).toHaveBeenCalledWith(1);
  });
});
