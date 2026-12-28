import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PeopleCard, type PeopleCardPerson } from './PeopleCard';

const onThumbnailClick = vi.fn();

const basePerson: PeopleCardPerson = {
  id: 12,
  name: 'ゆうき',
  distinguishingText: null,
  iconPath: null,
  contentCount: 32,
  thumbnails: [
    {
      contentId: 1,
      contentTypeId: 'manga',
      thumbnailUrl: '/api/media/1/thumbnail',
      maturityRatingId: null
    }
  ]
};

beforeEach(() => {
  onThumbnailClick.mockClear();
});

describe('PeopleCard', () => {
  it('名前と作品数を表示する', () => {
    render(
      <PeopleCard
        kind='creator'
        person={basePerson}
        onClick={vi.fn()}
        onThumbnailClick={onThumbnailClick}
      />
    );
    expect(screen.getByText('ゆうき')).toBeInTheDocument();
    expect(screen.getByText('32件')).toBeInTheDocument();
  });

  it('distinguishingText がある場合、名前の補足として表示する', () => {
    render(
      <PeopleCard
        kind='creator'
        person={{ ...basePerson, distinguishingText: '声優' }}
        onClick={vi.fn()}
        onThumbnailClick={onThumbnailClick}
      />
    );
    expect(screen.getByText(/声優/)).toBeInTheDocument();
  });

  it('代表サムネの画像を表示する', () => {
    render(
      <PeopleCard
        kind='creator'
        person={basePerson}
        onClick={vi.fn()}
        onThumbnailClick={onThumbnailClick}
      />
    );
    const img = screen.getByAltText('');
    expect(img).toHaveAttribute('src', '/api/media/1/thumbnail');
  });

  it('サムネが無い作品は ContentTypePlaceholder を表示する', () => {
    render(
      <PeopleCard
        kind='creator'
        person={{
          ...basePerson,
          thumbnails: [
            { contentId: 1, contentTypeId: 'manga', thumbnailUrl: null, maturityRatingId: null }
          ]
        }}
        onClick={vi.fn()}
        onThumbnailClick={onThumbnailClick}
      />
    );
    expect(screen.getByTestId('content-type-placeholder')).toBeInTheDocument();
  });

  it('種別バッジを表示する', () => {
    render(
      <PeopleCard
        kind='creator'
        person={basePerson}
        onClick={vi.fn()}
        onThumbnailClick={onThumbnailClick}
      />
    );
    expect(screen.getByText('manga')).toBeInTheDocument();
  });

  it('maturityNameById が渡された場合、年齢区分バッジを表示する', () => {
    render(
      <PeopleCard
        kind='creator'
        person={{
          ...basePerson,
          thumbnails: [
            { contentId: 1, contentTypeId: 'manga', thumbnailUrl: null, maturityRatingId: 'r18' }
          ]
        }}
        maturityNameById={new Map([['r18', 'R18']])}
        onClick={vi.fn()}
        onThumbnailClick={onThumbnailClick}
      />
    );
    expect(screen.getByText('R18')).toBeInTheDocument();
  });

  it('クリックで onClick が呼ばれる', async () => {
    const onClick = vi.fn();
    render(
      <PeopleCard
        kind='creator'
        person={basePerson}
        onClick={onClick}
        onThumbnailClick={onThumbnailClick}
      />
    );
    await userEvent.click(screen.getByRole('button', { name: /ゆうき/ }));
    expect(onClick).toHaveBeenCalledOnce();
  });

  it('サムネイルクリックで onThumbnailClick が該当作品の id で呼ばれる', async () => {
    render(
      <PeopleCard
        kind='creator'
        person={basePerson}
        onClick={vi.fn()}
        onThumbnailClick={onThumbnailClick}
      />
    );
    const img = screen.getByAltText('');
    await userEvent.click(img.closest('button')!);
    expect(onThumbnailClick).toHaveBeenCalledWith(1);
  });

  it('サムネイルクリックではカード本体の onClick が呼ばれない（伝播を止める）', async () => {
    const onClick = vi.fn();
    render(
      <PeopleCard
        kind='creator'
        person={basePerson}
        onClick={onClick}
        onThumbnailClick={onThumbnailClick}
      />
    );
    const img = screen.getByAltText('');
    await userEvent.click(img.closest('button')!);
    expect(onClick).not.toHaveBeenCalled();
  });

  // 3枚を超える分は横スクロールで見せるため、渡された分はすべて描画する（間引かない）
  it('渡されたサムネをすべて描画する', () => {
    render(
      <PeopleCard
        kind='creator'
        person={{
          ...basePerson,
          thumbnails: Array.from({ length: 8 }, (_, i) => ({
            contentId: i + 1,
            contentTypeId: 'manga',
            thumbnailUrl: `/api/media/${i + 1}/thumbnail`,
            maturityRatingId: null
          }))
        }}
        onClick={vi.fn()}
        onThumbnailClick={onThumbnailClick}
      />
    );
    expect(screen.getAllByAltText('')).toHaveLength(8);
  });

  it('サムネに載りきらない作品がある場合は「もっと見る」を出す', () => {
    render(
      <PeopleCard
        kind='creator'
        person={basePerson}
        onClick={vi.fn()}
        onThumbnailClick={onThumbnailClick}
      />
    );
    expect(screen.getByRole('button', { name: 'もっと見る' })).toBeInTheDocument();
  });

  it('全作品のサムネが載っている場合は「もっと見る」を出さない', () => {
    render(
      <PeopleCard
        kind='creator'
        person={{ ...basePerson, contentCount: 1 }}
        onClick={vi.fn()}
        onThumbnailClick={onThumbnailClick}
      />
    );
    expect(screen.queryByRole('button', { name: 'もっと見る' })).not.toBeInTheDocument();
  });

  it('「もっと見る」クリックで人物ページへ遷移する（カードと同じ遷移）', async () => {
    const onClick = vi.fn();
    render(
      <PeopleCard
        kind='creator'
        person={basePerson}
        onClick={onClick}
        onThumbnailClick={onThumbnailClick}
      />
    );
    await userEvent.click(screen.getByRole('button', { name: 'もっと見る' }));
    expect(onClick).toHaveBeenCalledOnce();
  });

  // series のように iconPath を持たないエンティティが代表画像を渡せる口
  it('person.imageUrl があればアバターの画像に使う', () => {
    render(
      <PeopleCard
        kind='series'
        person={{ ...basePerson, imageUrl: '/api/media/9/thumbnail' }}
        onClick={vi.fn()}
        onThumbnailClick={onThumbnailClick}
      />
    );
    const avatar = screen.getByRole('img', { name: 'ゆうき' });
    expect(avatar).toHaveAttribute('src', '/api/media/9/thumbnail');
  });

  describe('お気に入り', () => {
    it('onToggleFavorite が無ければ星を出さない', () => {
      render(
        <PeopleCard
          kind='creator'
          person={basePerson}
          onClick={vi.fn()}
          onThumbnailClick={onThumbnailClick}
        />
      );
      expect(screen.queryByRole('button', { name: /お気に入り/ })).not.toBeInTheDocument();
    });

    it('person.isFavorite を星の状態に反映する', () => {
      render(
        <PeopleCard
          kind='creator'
          person={{ ...basePerson, isFavorite: true }}
          onClick={vi.fn()}
          onThumbnailClick={onThumbnailClick}
          onToggleFavorite={vi.fn()}
        />
      );
      expect(screen.getByRole('button', { name: 'お気に入りを解除' })).toBeInTheDocument();
    });

    it('星クリックで onToggleFavorite が呼ばれ、カード本体の onClick は呼ばれない', async () => {
      const onClick = vi.fn();
      const onToggleFavorite = vi.fn();
      render(
        <PeopleCard
          kind='creator'
          person={basePerson}
          onClick={onClick}
          onThumbnailClick={onThumbnailClick}
          onToggleFavorite={onToggleFavorite}
        />
      );

      await userEvent.click(screen.getByRole('button', { name: 'お気に入りに追加' }));

      expect(onToggleFavorite).toHaveBeenCalledWith(true);
      expect(onClick).not.toHaveBeenCalled();
    });
  });
});
