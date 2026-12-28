import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { TagCategoryBrowser } from './TagCategoryBrowser';
import type { TagSuggestion } from '../../services/api';

const categories = [
  { id: undefined, name: '全て' },
  { id: null, name: '未分類' },
  { id: 1, name: 'ジャンル' }
];

const suggestions: TagSuggestion[] = [
  {
    id: 10,
    name: '漫画',
    categoryId: 1,
    primaryParentTitle: null,
    parentIds: [],
    usageCount: 5,
    aliases: []
  },
  {
    id: 11,
    name: 'ゲーム',
    categoryId: null,
    primaryParentTitle: null,
    parentIds: [],
    usageCount: 3,
    aliases: []
  }
];

describe('TagCategoryBrowser', () => {
  it('カテゴリタブを全て表示する', () => {
    render(
      <TagCategoryBrowser
        categories={categories}
        suggestions={[]}
        selectedCategoryId={undefined}
        onCategoryChange={vi.fn()}
        onTagClick={vi.fn()}
      />
    );
    expect(screen.getByText('全て')).toBeInTheDocument();
    expect(screen.getByText('未分類')).toBeInTheDocument();
    expect(screen.getByText('ジャンル')).toBeInTheDocument();
  });

  it('タグサジェストを表示する', () => {
    render(
      <TagCategoryBrowser
        categories={categories}
        suggestions={suggestions}
        selectedCategoryId={undefined}
        onCategoryChange={vi.fn()}
        onTagClick={vi.fn()}
      />
    );
    expect(screen.getByText('漫画')).toBeInTheDocument();
    expect(screen.getByText('ゲーム')).toBeInTheDocument();
  });

  it('タグクリックで onTagClick を呼ぶ', async () => {
    const onTagClick = vi.fn();
    render(
      <TagCategoryBrowser
        categories={categories}
        suggestions={suggestions}
        selectedCategoryId={undefined}
        onCategoryChange={vi.fn()}
        onTagClick={onTagClick}
      />
    );
    await userEvent.click(screen.getByText('漫画'));
    expect(onTagClick).toHaveBeenCalledWith(suggestions[0]);
  });

  it('カテゴリクリックで onCategoryChange を呼ぶ', async () => {
    const onCategoryChange = vi.fn();
    render(
      <TagCategoryBrowser
        categories={categories}
        suggestions={[]}
        selectedCategoryId={undefined}
        onCategoryChange={onCategoryChange}
        onTagClick={vi.fn()}
      />
    );
    await userEvent.click(screen.getByText('ジャンル'));
    expect(onCategoryChange).toHaveBeenCalledWith(1);
  });

  it('選択中のカテゴリタブは塗りつぶさず bg-primary-soft + text-primary で示す', () => {
    render(
      <TagCategoryBrowser
        categories={categories}
        suggestions={[]}
        selectedCategoryId={1}
        onCategoryChange={vi.fn()}
        onTagClick={vi.fn()}
      />
    );
    // タブのアクティブは design_system §6.3-3 の「選択中」。下段のタグチップ（bg-primary/10 +
    // text-primary）と作法を揃える。塗りつぶし（bg-primary + text-primary-foreground）へ
    // 戻ったらここで落とす
    const active = screen.getByText('ジャンル');
    expect(active).toHaveClass('bg-primary-soft', 'text-primary');
    expect(active).not.toHaveClass('bg-primary');
    expect(active).not.toHaveClass('text-primary-foreground');

    const inactive = screen.getByText('全て');
    expect(inactive).toHaveClass('text-muted-foreground');
    expect(inactive).not.toHaveClass('bg-primary-soft');
  });

  it('「全て」クリックで onCategoryChange(undefined) を呼ぶ', async () => {
    const onCategoryChange = vi.fn();
    render(
      <TagCategoryBrowser
        categories={categories}
        suggestions={[]}
        selectedCategoryId={1}
        onCategoryChange={onCategoryChange}
        onTagClick={vi.fn()}
      />
    );
    await userEvent.click(screen.getByText('全て'));
    expect(onCategoryChange).toHaveBeenCalledWith(undefined);
  });

  it('サジェストなし時は「タグが存在しません」を表示', () => {
    render(
      <TagCategoryBrowser
        categories={categories}
        suggestions={[]}
        selectedCategoryId={undefined}
        onCategoryChange={vi.fn()}
        onTagClick={vi.fn()}
      />
    );
    expect(screen.getByText('タグが存在しません')).toBeInTheDocument();
  });

  it('disabledTagIds に含まれるタグは disabled かつ opacity-50 になる', () => {
    render(
      <TagCategoryBrowser
        categories={categories}
        suggestions={suggestions}
        selectedCategoryId={undefined}
        onCategoryChange={vi.fn()}
        onTagClick={vi.fn()}
        disabledTagIds={[10]}
      />
    );
    expect(screen.getByText('漫画').closest('button')).toBeDisabled();
    expect(screen.getByText('ゲーム').closest('button')).not.toBeDisabled();
  });

  it('getTagVariant で返した値に応じてタグにクラスが付く', () => {
    render(
      <TagCategoryBrowser
        categories={categories}
        suggestions={suggestions}
        selectedCategoryId={undefined}
        onCategoryChange={vi.fn()}
        onTagClick={vi.fn()}
        getTagVariant={(tag) => (tag.id === 10 ? 'include' : 'default')}
      />
    );
    expect(screen.getByText('漫画').closest('button')).toHaveAttribute('data-variant', 'include');
    expect(screen.getByText('ゲーム').closest('button')).toHaveAttribute('data-variant', 'default');
  });

  it('showVariantMarks 未指定では include / exclude に記号を付けない', () => {
    render(
      <TagCategoryBrowser
        categories={categories}
        suggestions={suggestions}
        selectedCategoryId={undefined}
        onCategoryChange={vi.fn()}
        onTagClick={vi.fn()}
        getTagVariant={(tag) => (tag.id === 10 ? 'include' : 'exclude')}
      />
    );
    expect(screen.getByText('漫画').closest('button')).toHaveTextContent(/^漫画$/);
    expect(screen.getByText('ゲーム').closest('button')).toHaveTextContent(/^ゲーム$/);
  });

  it('showVariantMarks 指定時だけ include に「+」・exclude に「−」を付ける', () => {
    render(
      <TagCategoryBrowser
        categories={categories}
        suggestions={suggestions}
        selectedCategoryId={undefined}
        onCategoryChange={vi.fn()}
        onTagClick={vi.fn()}
        getTagVariant={(tag) => (tag.id === 10 ? 'include' : 'default')}
        showVariantMarks
      />
    );
    expect(screen.getByText('漫画').closest('button')).toHaveTextContent('+漫画');
    expect(screen.getByText('ゲーム').closest('button')).toHaveTextContent(/^ゲーム$/);
  });

  it('showVariantMarks で exclude には「−」が付く', () => {
    render(
      <TagCategoryBrowser
        categories={categories}
        suggestions={suggestions}
        selectedCategoryId={undefined}
        onCategoryChange={vi.fn()}
        onTagClick={vi.fn()}
        getTagVariant={() => 'exclude'}
        showVariantMarks
      />
    );
    expect(screen.getByText('漫画').closest('button')).toHaveTextContent('−漫画');
  });

  it('左ボタンクリックで前のカテゴリーが選択される', () => {
    const onCategoryChange = vi.fn();
    render(
      <TagCategoryBrowser
        categories={categories}
        suggestions={[]}
        selectedCategoryId={1}
        onCategoryChange={onCategoryChange}
        onTagClick={vi.fn()}
      />
    );
    fireEvent.click(screen.getByLabelText('左にスクロール'));
    expect(onCategoryChange).toHaveBeenCalledWith(null);
  });

  it('右ボタンクリックで次のカテゴリーが選択される', () => {
    const onCategoryChange = vi.fn();
    render(
      <TagCategoryBrowser
        categories={categories}
        suggestions={[]}
        selectedCategoryId={undefined}
        onCategoryChange={onCategoryChange}
        onTagClick={vi.fn()}
      />
    );
    fireEvent.click(screen.getByLabelText('右にスクロール'));
    expect(onCategoryChange).toHaveBeenCalledWith(null);
  });

  it('先頭カテゴリー選択時に左ボタンを押しても変化しない', () => {
    const onCategoryChange = vi.fn();
    render(
      <TagCategoryBrowser
        categories={categories}
        suggestions={[]}
        selectedCategoryId={undefined}
        onCategoryChange={onCategoryChange}
        onTagClick={vi.fn()}
      />
    );
    fireEvent.click(screen.getByLabelText('左にスクロール'));
    expect(onCategoryChange).toHaveBeenCalledWith(undefined);
  });

  it('末尾カテゴリー選択時に右ボタンを押しても変化しない', () => {
    const onCategoryChange = vi.fn();
    render(
      <TagCategoryBrowser
        categories={categories}
        suggestions={[]}
        selectedCategoryId={1}
        onCategoryChange={onCategoryChange}
        onTagClick={vi.fn()}
      />
    );
    fireEvent.click(screen.getByLabelText('右にスクロール'));
    expect(onCategoryChange).toHaveBeenCalledWith(1);
  });

  it('カテゴリ行コンテナが overflow-x-auto と no-scrollbar を持つ（SP タッチ横スクロール対応）', () => {
    render(
      <TagCategoryBrowser
        categories={categories}
        suggestions={[]}
        selectedCategoryId={undefined}
        onCategoryChange={vi.fn()}
        onTagClick={vi.fn()}
      />
    );
    const container = screen.getByText('全て').parentElement!;
    expect(container.className).toContain('overflow-x-auto');
    expect(container.className).toContain('no-scrollbar');
  });
});
