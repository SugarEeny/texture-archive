import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PeopleThumbnailCarousel } from './PeopleThumbnailCarousel';
import type { PeopleCardThumbnail } from './PeopleThumbnailCell';

const thumbnails: PeopleCardThumbnail[] = Array.from({ length: 10 }, (_, i) => ({
  contentId: i + 1,
  contentTypeId: 'manga',
  thumbnailUrl: `/api/media/${i + 1}/thumbnail`,
  maturityRatingId: null
}));

function renderComponent(
  overrides: Partial<React.ComponentProps<typeof PeopleThumbnailCarousel>> = {}
) {
  const props = {
    thumbnails,
    itemClassName: 'w-40',
    hasMore: false,
    onThumbnailClick: vi.fn(),
    onMoreClick: vi.fn(),
    ...overrides
  };
  render(<PeopleThumbnailCarousel {...props} />);
  return props;
}

/**
 * jsdom はレイアウトを持たず scrollWidth/clientWidth が常に 0 のため、
 * 「横にはみ出している」状況は明示的に作る（矢印の出し分けはこの値だけで決まる）
 */
function fakeOverflow(scrollLeft: number) {
  const scroller = screen.getByTestId('people-thumbnail-carousel');
  Object.defineProperty(scroller, 'scrollWidth', { value: 1000, configurable: true });
  Object.defineProperty(scroller, 'clientWidth', { value: 500, configurable: true });
  Object.defineProperty(scroller, 'scrollLeft', { value: scrollLeft, writable: true });
  scroller.scrollBy = vi.fn();
  fireEvent.scroll(scroller);
  return scroller;
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe('PeopleThumbnailCarousel', () => {
  it('渡されたサムネをすべて描画する', () => {
    renderComponent();
    expect(screen.getAllByAltText('')).toHaveLength(10);
  });

  it('サムネクリックで onThumbnailClick に contentId を渡す', async () => {
    const { onThumbnailClick } = renderComponent();
    await userEvent.click(screen.getAllByAltText('')[2].closest('button')!);
    expect(onThumbnailClick).toHaveBeenCalledWith(3);
  });

  it('hasMore=true のとき末尾に「もっと見る」を出す', () => {
    renderComponent({ hasMore: true });
    expect(screen.getByRole('button', { name: 'もっと見る' })).toBeInTheDocument();
  });

  it('hasMore=false のときは「もっと見る」を出さない', () => {
    renderComponent();
    expect(screen.queryByRole('button', { name: 'もっと見る' })).not.toBeInTheDocument();
  });

  it('「もっと見る」クリックで onMoreClick が呼ばれる', async () => {
    const { onMoreClick } = renderComponent({ hasMore: true });
    await userEvent.click(screen.getByRole('button', { name: 'もっと見る' }));
    expect(onMoreClick).toHaveBeenCalledOnce();
  });

  it('横にはみ出していないときは送りボタンを出さない', () => {
    renderComponent();
    expect(screen.queryByRole('button', { name: '次のサムネイル' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '前のサムネイル' })).not.toBeInTheDocument();
  });

  it('右にスクロール余地があるとき「次のサムネイル」を出す（左端では戻るボタンは出さない）', () => {
    renderComponent();
    fakeOverflow(0);
    expect(screen.getByRole('button', { name: '次のサムネイル' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '前のサムネイル' })).not.toBeInTheDocument();
  });

  it('右端まで送ると「前のサムネイル」だけになる', () => {
    renderComponent();
    fakeOverflow(500);
    expect(screen.getByRole('button', { name: '前のサムネイル' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '次のサムネイル' })).not.toBeInTheDocument();
  });

  it('送りボタンで表示幅ぶん横スクロールする', async () => {
    renderComponent();
    const scroller = fakeOverflow(0);
    await userEvent.click(screen.getByRole('button', { name: '次のサムネイル' }));
    expect(scroller.scrollBy).toHaveBeenCalledWith(
      expect.objectContaining({ left: expect.any(Number) })
    );
    expect(vi.mocked(scroller.scrollBy).mock.calls[0][0]).toMatchObject({ left: 400 });
  });
});
