import { render, screen, within, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import React from 'react';
import type { ProcessingInfo } from '../../hooks/useProcessingStatus';
import { createMockPurchaseContent } from '../../test-utils/mockContent';

const mockUseProcessingStatus = vi.fn<() => ProcessingInfo | null>(() => null);
vi.mock('../../hooks/useProcessingStatus', () => ({
  useProcessingStatus: () => mockUseProcessingStatus()
}));

const mockNavigate = vi.fn();
const mockLocation = { pathname: '/contents', search: '' };
vi.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate,
  useLocation: () => mockLocation
}));

vi.mock('../ui/context-menu', () => ({
  ContextMenu: ({ children }: { children: React.ReactNode }) => {
    return React.createElement(React.Fragment, null, children);
  },
  ContextMenuTrigger: ({ children }: { children: React.ReactNode }) =>
    React.createElement(React.Fragment, null, children)
}));

vi.mock('./ContentCardMenu', () => ({
  ContentCardMenuContent: () => {
    return null;
  }
}));

import ContentGalleryCell from './ContentGalleryCell';
import { resetNewBadgeSettingForTest } from '../../utils/newBadgeSettingStore';
import { seedNewBadgeSetting } from '../../test-utils/seedNewBadgeSetting';
import GalleryGridList, { GALLERY_GRID_CLASS_NAME } from './GalleryGridList';

const mockProduct = createMockPurchaseContent({
  title: 'テストコンテンツ',
  maturity: 'all',
  type: 'manga'
});

const defaultSelection = {
  isSelected: false,
  selectionModeRef: { current: false } as React.RefObject<boolean>,
  index: 0,
  onSelect: vi.fn(),
  onAddToSelection: vi.fn()
};

const withThumb = { ...mockProduct, thumbnailUrl: 'https://example.com/thumb.jpg' };

beforeEach(() => {
  vi.clearAllMocks();
  mockUseProcessingStatus.mockReturnValue(null);
  resetNewBadgeSettingForTest();
});

describe('ContentGalleryCell', () => {
  it('新着の作品ではサムネ左下に「新着」が出る', async () => {
    await seedNewBadgeSetting();
    render(
      <ContentGalleryCell
        product={{ ...mockProduct, createdAt: new Date().toISOString() }}
        selection={defaultSelection}
      />
    );
    expect(screen.getByText('新着')).toHaveClass('absolute', 'bottom-1.5', 'left-1.5');
  });

  it('バッジが常に出る', () => {
    render(
      <ContentGalleryCell
        product={{ ...mockProduct, maturity: 'r18' }}
        maturityName='R18'
        selection={defaultSelection}
      />
    );
    expect(screen.getByText('manga')).toBeInTheDocument();
    expect(screen.getByText('R18')).toBeInTheDocument();
  });

  it('TagCard と同じカード（枠・面・ホバー）で、サムネは 1:1 の rounded-lg', () => {
    render(<ContentGalleryCell product={withThumb} selection={defaultSelection} />);
    const thumb = screen.getByTestId('row-thumbnail');
    expect(thumb.className).toContain('aspect-square');
    expect(thumb.className).toContain('rounded-lg');
    const card = thumb.closest('article');
    expect(card).toHaveClass('rounded-xl', 'border', 'border-border', 'bg-card', 'p-3');
    expect(card).toHaveClass('hover:bg-accent');
  });

  it('進捗バーは出さない（進捗がある作品でも）', () => {
    render(
      <ContentGalleryCell
        product={{ ...withThumb, progressPercent: 50 }}
        selection={defaultSelection}
      />
    );
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
  });

  it('タイトルは常にサムネの下に 1 行（truncate）で出る。ホバー帯は無い', () => {
    render(<ContentGalleryCell product={withThumb} selection={defaultSelection} />);
    const title = screen.getByText('テストコンテンツ');
    expect(title.className).toContain('truncate');
    expect(title.className).toContain('text-sm');
    expect(title.closest('[data-testid="row-thumbnail"]')).toBeNull();
    expect(title.parentElement?.tagName).toBe('ARTICLE');
    expect(screen.getAllByText('テストコンテンツ')).toHaveLength(1);
  });

  it('右上の★は card variant ではサムネの右上隅に合わせた位置（top-4.5 right-4.5）', () => {
    const { container } = render(
      <ContentGalleryCell product={withThumb} selection={defaultSelection} />
    );
    const slot = container.querySelector('article > .absolute.z-10');
    expect(slot).toHaveClass('top-4.5', 'right-4.5');
  });

  it('サムネ無しでもタイトルは下の行に 1 回だけ出す（プレースホルダーには重ねない）', () => {
    render(<ContentGalleryCell product={mockProduct} selection={defaultSelection} />);
    expect(
      within(screen.getByTestId('content-type-placeholder')).queryByText('テストコンテンツ')
    ).toBeNull();
    expect(screen.getAllByText('テストコンテンツ')).toHaveLength(1);
  });

  it('通常クリックで詳細へ遷移する', () => {
    render(<ContentGalleryCell product={withThumb} selection={defaultSelection} />);
    fireEvent.click(screen.getByTestId('row-thumbnail'));
    expect(mockNavigate).toHaveBeenCalled();
  });
});

describe('GalleryGridList', () => {
  it('className を固定し、props の className では上書きされない', () => {
    render(<GalleryGridList data-testid='list' className='x' />);
    expect(screen.getByTestId('list').className).toBe(GALLERY_GRID_CLASS_NAME);
    expect(GALLERY_GRID_CLASS_NAME).toContain('minmax(min(160px,100%),1fr)');
    expect(GALLERY_GRID_CLASS_NAME).toContain('gap-4');
    expect(GALLERY_GRID_CLASS_NAME).toContain('[--ta-thumb-fit:cover]');
  });
});
