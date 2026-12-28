import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SuggestionPeopleSection } from './SuggestionPeopleSection';
import type { SearchSuggestions } from '../../services/api';

type PublisherItem = SearchSuggestions['publishers'][number];
type CreatorItem = SearchSuggestions['creators'][number];

const mockPublishers: PublisherItem[] = [{ id: 1, name: 'パブリッシャーA', iconPath: null }];
const mockCreators: CreatorItem[] = [
  { id: 10, name: 'クリエイターX', iconPath: null },
  { id: 11, name: 'クリエイターY', iconPath: null }
];

describe('SuggestionPeopleSection', () => {
  it('パブリッシャーもクリエイターも空の場合は何も表示しない', () => {
    const { container } = render(
      <SuggestionPeopleSection
        publishers={[]}
        creators={[]}
        onPublisherClick={vi.fn()}
        onCreatorClick={vi.fn()}
      />
    );
    expect(container.firstChild).toBeNull();
  });

  it('セクション見出し「クリエイター / パブリッシャー」を表示する', () => {
    render(
      <SuggestionPeopleSection
        publishers={mockPublishers}
        creators={mockCreators}
        onPublisherClick={vi.fn()}
        onCreatorClick={vi.fn()}
      />
    );
    expect(screen.getByText('クリエイター / パブリッシャー')).toBeInTheDocument();
  });

  it('パブリッシャー名を表示する', () => {
    render(
      <SuggestionPeopleSection
        publishers={mockPublishers}
        creators={[]}
        onPublisherClick={vi.fn()}
        onCreatorClick={vi.fn()}
      />
    );
    expect(screen.getByText('パブリッシャーA')).toBeInTheDocument();
  });

  it('クリエイター名をすべて表示する', () => {
    render(
      <SuggestionPeopleSection
        publishers={[]}
        creators={mockCreators}
        onPublisherClick={vi.fn()}
        onCreatorClick={vi.fn()}
      />
    );
    expect(screen.getByText('クリエイターX')).toBeInTheDocument();
    expect(screen.getByText('クリエイターY')).toBeInTheDocument();
  });

  it('パブリッシャーをクリックすると onPublisherClick が呼ばれる', async () => {
    const user = userEvent.setup();
    const onPublisherClick = vi.fn();
    render(
      <SuggestionPeopleSection
        publishers={mockPublishers}
        creators={[]}
        onPublisherClick={onPublisherClick}
        onCreatorClick={vi.fn()}
      />
    );
    await user.click(screen.getByText('パブリッシャーA'));
    expect(onPublisherClick).toHaveBeenCalledWith(mockPublishers[0]);
  });

  it('クリエイターをクリックすると onCreatorClick が呼ばれる', async () => {
    const user = userEvent.setup();
    const onCreatorClick = vi.fn();
    render(
      <SuggestionPeopleSection
        publishers={[]}
        creators={mockCreators}
        onPublisherClick={vi.fn()}
        onCreatorClick={onCreatorClick}
      />
    );
    await user.click(screen.getByText('クリエイターX'));
    expect(onCreatorClick).toHaveBeenCalledWith(mockCreators[0]);
  });

  it('activePublisherIndex に対応するパブリッシャーがハイライトされる', () => {
    render(
      <SuggestionPeopleSection
        publishers={mockPublishers}
        creators={mockCreators}
        onPublisherClick={vi.fn()}
        onCreatorClick={vi.fn()}
        activePublisherIndex={0}
      />
    );
    const publisherBtn = screen.getByRole('button', { name: /パブリッシャーA/ });
    expect(publisherBtn.classList.contains('bg-accent')).toBe(true);
  });

  it('activeCreatorIndex に対応するクリエイターがハイライトされる', () => {
    render(
      <SuggestionPeopleSection
        publishers={mockPublishers}
        creators={mockCreators}
        onPublisherClick={vi.fn()}
        onCreatorClick={vi.fn()}
        activeCreatorIndex={1}
      />
    );
    const creatorBtn = screen.getByRole('button', { name: /クリエイターY/ });
    expect(creatorBtn.classList.contains('bg-accent')).toBe(true);
    const creatorBtnX = screen.getByRole('button', { name: /クリエイターX/ });
    expect(creatorBtnX.classList.contains('bg-accent')).toBe(false);
  });
});

describe('SuggestionPeopleSection（別名で当たった行）', () => {
  it('matchedAlias があれば「（旧: ○○）」と補足し、無い行には出さない', () => {
    render(
      <SuggestionPeopleSection
        publishers={[{ id: 1, name: 'サークル山田', iconPath: null, matchedAlias: '山田工房' }]}
        creators={[{ id: 10, name: '山田太郎', iconPath: null }]}
        onPublisherClick={vi.fn()}
        onCreatorClick={vi.fn()}
      />
    );
    expect(screen.getByText('（旧: 山田工房）')).toBeInTheDocument();
    expect(screen.getAllByText(/（旧:/)).toHaveLength(1);
  });
});
