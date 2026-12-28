import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PeopleGalleryCard } from './PeopleGalleryCard';
import type { PeopleCardPerson, PeopleCardThumbnail } from './PeopleCard';

const onThumbnailClick = vi.fn();
const onClick = vi.fn();

const thumb = (n: number): PeopleCardThumbnail => ({
  contentId: n,
  contentTypeId: 'manga',
  thumbnailUrl: `/api/media/${n}/thumbnail`,
  maturityRatingId: null
});

const basePerson: PeopleCardPerson = {
  id: 12,
  name: 'ゆうき',
  distinguishingText: null,
  iconPath: null,
  contentCount: 32,
  thumbnails: [thumb(1), thumb(2), thumb(3)]
};

function renderCard(
  person: PeopleCardPerson = basePerson,
  kind: 'creator' | 'publisher' | 'series' = 'creator',
  onToggleFavorite?: (next: boolean) => void
) {
  return render(
    <PeopleGalleryCard
      kind={kind}
      person={person}
      onClick={onClick}
      onThumbnailClick={onThumbnailClick}
      onToggleFavorite={onToggleFavorite}
    />
  );
}

beforeEach(() => {
  onThumbnailClick.mockClear();
  onClick.mockClear();
});

describe('PeopleGalleryCard', () => {
  it('creator: 名前と「N件」を表示する', () => {
    renderCard();
    expect(screen.getByText('ゆうき')).toBeInTheDocument();
    expect(screen.getByText('32件')).toBeInTheDocument();
  });

  it('creator: distinguishingText があれば「補足・N件」', () => {
    renderCard({ ...basePerson, distinguishingText: '声優' });
    expect(screen.getByText('声優・32件')).toBeInTheDocument();
  });

  it('publisher: 「N件」', () => {
    renderCard(basePerson, 'publisher');
    expect(screen.getByText('32件')).toBeInTheDocument();
  });

  it('series: 「全N巻」', () => {
    renderCard({ ...basePerson, contentCount: 5 }, 'series');
    expect(screen.getByText('全5巻')).toBeInTheDocument();
  });

  it('サムネ3枚が button になる', () => {
    renderCard();
    const imgs = screen.getAllByAltText('');
    expect(imgs).toHaveLength(3);
    imgs.forEach((img) => expect(img.closest('button')).not.toBeNull());
  });

  it('4件以上渡しても3枚だけ出す', () => {
    renderCard({ ...basePerson, thumbnails: [thumb(1), thumb(2), thumb(3), thumb(4)] });
    expect(screen.getAllByAltText('')).toHaveLength(3);
    expect(screen.queryByTestId('gallery-empty-slot')).toBeNull();
  });

  it('2件なら空き枠が1つ（button にしない）', () => {
    renderCard({ ...basePerson, thumbnails: [thumb(1), thumb(2)] });
    expect(screen.getAllByAltText('')).toHaveLength(2);
    const slots = screen.getAllByTestId('gallery-empty-slot');
    expect(slots).toHaveLength(1);
    expect(slots[0].tagName).not.toBe('BUTTON');
  });

  it('種別バッジを表示する', () => {
    renderCard({ ...basePerson, thumbnails: [thumb(1)] });
    expect(screen.getByText('manga')).toBeInTheDocument();
  });

  it('サムネを押すと onThumbnailClick(contentId)、本体 onClick は呼ばない', async () => {
    renderCard();
    await userEvent.click(screen.getAllByAltText('')[1]);
    expect(onThumbnailClick).toHaveBeenCalledWith(2);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('本体クリックと Enter で onClick', async () => {
    renderCard();
    const body = screen.getByText('ゆうき').closest('[role=button]') as HTMLElement;
    await userEvent.click(body);
    expect(onClick).toHaveBeenCalledTimes(1);
    body.focus();
    await userEvent.keyboard('{Enter}');
    expect(onClick).toHaveBeenCalledTimes(2);
  });

  it('星: 未指定なら出さない', () => {
    renderCard();
    expect(screen.queryByRole('button', { name: /お気に入り/ })).toBeNull();
  });

  it('星: 押すと反転値を通知し本体 onClick は呼ばない', async () => {
    const onToggleFavorite = vi.fn();
    renderCard({ ...basePerson, isFavorite: false }, 'creator', onToggleFavorite);
    await userEvent.click(screen.getByRole('button', { name: /お気に入り/ }));
    expect(onToggleFavorite).toHaveBeenCalledWith(true);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('星: isFavorite=true なら false を通知する', async () => {
    const onToggleFavorite = vi.fn();
    renderCard({ ...basePerson, isFavorite: true }, 'creator', onToggleFavorite);
    await userEvent.click(screen.getByRole('button', { name: /お気に入り/ }));
    expect(onToggleFavorite).toHaveBeenCalledWith(false);
  });

  it('series: imageUrl の画像をアバターに出し、角丸四角にする', () => {
    renderCard({ ...basePerson, name: 'シリーズA', imageUrl: '/api/media/9/thumbnail' }, 'series');
    const img = screen.getByAltText('シリーズA');
    expect(img).toHaveAttribute('src', '/api/media/9/thumbnail');
    expect(img.parentElement).toHaveClass('rounded-sm');
    expect(img.parentElement).not.toHaveClass('rounded-full');
  });
});
