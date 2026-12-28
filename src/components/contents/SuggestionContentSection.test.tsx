import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SuggestionContentSection } from './SuggestionContentSection';
import type { SearchSuggestions } from '../../services/api';

type ContentItem = SearchSuggestions['contents'][number];

const mockContents: ContentItem[] = [
  { id: 1, title: '作品タイトルA', thumbnailUrl: '/thumb/a.jpg', contentTypeId: 'manga' },
  { id: 2, title: '作品タイトルB', thumbnailUrl: null, contentTypeId: 'video' }
];

describe('SuggestionContentSection', () => {
  it('コンテンツがない場合は何も表示しない', () => {
    const { container } = render(
      <SuggestionContentSection contents={[]} onContentClick={vi.fn()} />
    );
    expect(container.firstChild).toBeNull();
  });

  it('セクション見出し「作品」を表示する', () => {
    render(<SuggestionContentSection contents={mockContents} onContentClick={vi.fn()} />);
    expect(screen.getByText('作品')).toBeInTheDocument();
  });

  it('コンテンツタイトルをすべて表示する', () => {
    render(<SuggestionContentSection contents={mockContents} onContentClick={vi.fn()} />);
    expect(screen.getByText('作品タイトルA')).toBeInTheDocument();
    expect(screen.getByText('作品タイトルB')).toBeInTheDocument();
  });

  it('コンテンツをクリックすると onContentClick が呼ばれる', async () => {
    const user = userEvent.setup();
    const onContentClick = vi.fn();
    render(<SuggestionContentSection contents={mockContents} onContentClick={onContentClick} />);
    await user.click(screen.getByText('作品タイトルA'));
    expect(onContentClick).toHaveBeenCalledWith(mockContents[0]);
  });

  it('thumbnailUrl がある場合は img 要素を表示する', () => {
    render(<SuggestionContentSection contents={mockContents} onContentClick={vi.fn()} />);
    const img = screen.getByRole('img', { name: '作品タイトルA' });
    expect(img).toHaveAttribute('src', '/thumb/a.jpg');
  });

  it('thumbnailUrl が null の場合は種別プレースホルダーを表示する', () => {
    const noThumbContent: ContentItem[] = [
      { id: 3, title: 'サムネなし作品', thumbnailUrl: null, contentTypeId: 'novel' }
    ];
    render(<SuggestionContentSection contents={noThumbContent} onContentClick={vi.fn()} />);
    // 実サムネイル <img alt={title}> は存在せず、種別プレースホルダーが表示される
    expect(screen.queryByRole('img', { name: 'サムネなし作品' })).toBeNull();
    expect(screen.getByRole('img', { name: '文章' })).toBeInTheDocument();
  });

  it('activeIndex に対応するアイテムがハイライトされる', () => {
    render(
      <SuggestionContentSection contents={mockContents} onContentClick={vi.fn()} activeIndex={0} />
    );
    const buttons = screen.getAllByRole('button');
    expect(buttons[0].classList.contains('bg-accent')).toBe(true);
    expect(buttons[1].classList.contains('bg-accent')).toBe(false);
  });

  it('activeIndex が -1 の場合はどのアイテムもハイライトされない', () => {
    render(
      <SuggestionContentSection contents={mockContents} onContentClick={vi.fn()} activeIndex={-1} />
    );
    const buttons = screen.getAllByRole('button');
    buttons.forEach((btn) => {
      expect(btn.classList.contains('bg-accent')).toBe(false);
    });
  });
});
