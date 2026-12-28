import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PeopleDetailHeader } from './PeopleDetailHeader';

describe('PeopleDetailHeader', () => {
  it('名前と作品数を表示する', () => {
    render(
      <PeopleDetailHeader
        kind='creator'
        id={12}
        name='ゆうき'
        distinguishingText={null}
        iconPath={null}
        totalCount={32}
      />
    );
    expect(screen.getByText('ゆうき')).toBeInTheDocument();
    expect(screen.getByText(/32件/)).toBeInTheDocument();
  });

  // 左右ガターはページルート（CreatorDetailPage / PublisherDetailPage）が一括で持つ。
  // ここで px-4 を持つとカードとヘッダーで左端がずれる
  it('左右パディングは持たず縦の余白だけを持つ', () => {
    const { container } = render(
      <PeopleDetailHeader
        kind='creator'
        id={12}
        name='ゆうき'
        distinguishingText={null}
        iconPath={null}
        totalCount={32}
      />
    );
    const root = container.firstElementChild;
    expect(root).not.toHaveClass('px-4');
    expect(root).toHaveClass('py-5');
  });

  it('distinguishingText を表示する', () => {
    render(
      <PeopleDetailHeader
        kind='creator'
        id={12}
        name='ゆうき'
        distinguishingText='声優'
        iconPath={null}
        totalCount={32}
      />
    );
    expect(screen.getByText(/声優/)).toBeInTheDocument();
  });

  describe('外部リンク', () => {
    const linkProps = {
      kind: 'creator' as const,
      id: 12,
      name: 'ゆうき',
      iconPath: null,
      totalCount: 32
    };
    const sampleLink = {
      id: 1,
      url: 'https://example.com/creators/12',
      label: '公式サイト',
      sortOrder: 0,
      platform: null,
      resolvedBy: null
    };

    // series は links を持たないため、渡さなければ行ごと出ない
    it('links を渡さなければリンクチップを出さない', () => {
      render(<PeopleDetailHeader {...linkProps} kind='series' />);
      expect(screen.queryByRole('link')).not.toBeInTheDocument();
    });

    it('links が空配列ならリンクチップを出さない', () => {
      render(<PeopleDetailHeader {...linkProps} links={[]} />);
      expect(screen.queryByRole('link')).not.toBeInTheDocument();
    });

    it('links を渡すとリンクチップを出す', () => {
      render(<PeopleDetailHeader {...linkProps} links={[sampleLink]} />);
      expect(screen.getByRole('link', { name: '公式サイト' })).toBeInTheDocument();
    });

    it('リンクは 1 回だけ描かれる', () => {
      render(<PeopleDetailHeader {...linkProps} links={[sampleLink]} coverUrl='/cover.webp' />);
      expect(screen.getAllByRole('link')).toHaveLength(1);
    });

    it('カバーありのリンクチップは @2xl 以上でだけ帯の上の色になる（tone=auto）', () => {
      render(<PeopleDetailHeader {...linkProps} links={[sampleLink]} coverUrl='/cover.webp' />);
      expect(screen.getByRole('link').className).toContain('@2xl:bg-on-art-track');
    });
  });

  describe('お気に入り', () => {
    const baseProps = {
      kind: 'creator' as const,
      id: 12,
      name: 'ゆうき',
      iconPath: null,
      totalCount: 32
    };

    it('onToggleFavorite が無ければ星を出さない', () => {
      render(<PeopleDetailHeader {...baseProps} />);
      expect(screen.queryByRole('button', { name: /お気に入り/ })).not.toBeInTheDocument();
    });

    it('isFavorite を星の状態に反映する', () => {
      render(<PeopleDetailHeader {...baseProps} isFavorite onToggleFavorite={vi.fn()} />);
      expect(screen.getByRole('button', { name: 'お気に入りを解除' })).toBeInTheDocument();
    });

    it('星クリックで反転後の値が渡される', async () => {
      const onToggleFavorite = vi.fn();
      render(
        <PeopleDetailHeader {...baseProps} isFavorite={false} onToggleFavorite={onToggleFavorite} />
      );

      await userEvent.click(screen.getByRole('button', { name: 'お気に入りに追加' }));

      expect(onToggleFavorite).toHaveBeenCalledWith(true);
    });
  });

  describe('カバー', () => {
    const coverProps = {
      kind: 'creator' as const,
      id: 12,
      name: 'ゆうき',
      iconPath: null,
      totalCount: 32
    };
    const getBand = (c: HTMLElement) => c.querySelector('img[src="/cover.webp"]');

    it('coverUrl 無しなら帯が無く、アバターは 56px で重ならず、根は @container', () => {
      const { container } = render(<PeopleDetailHeader {...coverProps} />);
      expect(container.querySelector('img')).toBeNull();
      expect(container.querySelector('.aspect-\\[3\\/1\\]')).toBeNull();
      expect(container.firstElementChild).toHaveClass('@container', 'flex', 'flex-col', 'py-5');
      expect(screen.getByText('ゆ')).toHaveClass('size-14');
      expect(screen.getByText('ゆ')).not.toHaveClass('ring-4');
    });

    it('coverUrl ありなら 3:1 のバナーに img が付き、アイデンティティが帯と重ねの両方のクラスを持つ', () => {
      const { container } = render(<PeopleDetailHeader {...coverProps} coverUrl='/cover.webp' />);
      const band = getBand(container);
      expect(band).toHaveAttribute('alt', '');
      expect(band?.parentElement).toHaveClass('aspect-[3/1]', 'overflow-hidden', 'rounded-xl');
      expect(band?.parentElement?.parentElement).toHaveClass('relative');
      // 広い: バナー下端の scrim の帯 / 狭い: アバターが下縁に半分重なる
      const identity = screen.getByText('ゆうき').parentElement?.parentElement?.parentElement;
      expect(identity).toHaveClass(
        '@2xl:absolute',
        '@2xl:inset-x-0',
        '@2xl:bottom-0',
        '@2xl:bg-on-art-scrim'
      );
      const avatar = screen.getByText('ゆ');
      expect(avatar).toHaveClass('size-14', '@2xl:size-[72px]', '-mt-7', 'ring-4', 'z-[1]');
    });

    it('補足行に区別用テキスト・作品数・別名を出す', () => {
      render(
        <PeopleDetailHeader
          {...coverProps}
          distinguishingText='漫画家'
          aliases={['宮子', 'Miyako']}
        />
      );
      expect(screen.getByText('漫画家・作品32件・別名 宮子 / Miyako')).toBeInTheDocument();
    });

    it('img の error で帯が消え、カバー無しの組みに戻る', () => {
      const { container } = render(<PeopleDetailHeader {...coverProps} coverUrl='/cover.webp' />);
      fireEvent.error(getBand(container)!);
      expect(getBand(container)).toBeNull();
      expect(screen.getByText('ゆ')).not.toHaveClass('ring-4');
    });

    it('失敗後に src が変われば帯が復帰する', () => {
      const { container, rerender } = render(
        <PeopleDetailHeader {...coverProps} coverUrl='/cover.webp' />
      );
      fireEvent.error(getBand(container)!);
      rerender(<PeopleDetailHeader {...coverProps} coverUrl='/cover2.webp' />);
      expect(container.querySelector('img[src="/cover2.webp"]')).not.toBeNull();
    });

    it('publisher でも coverUrl を渡さなければ帯が出ない', () => {
      const { container } = render(<PeopleDetailHeader {...coverProps} kind='publisher' />);
      expect(container.querySelector('img')).toBeNull();
    });
  });

  describe('成人向け（R18）', () => {
    const base = { kind: 'creator', id: 1, name: 'ゆうき', totalCount: 1 } as const;

    it('adult で名前の右に R18 を出し、渡さなければ出ない', () => {
      const { rerender } = render(<PeopleDetailHeader {...base} />);
      expect(screen.queryByText('R18')).not.toBeInTheDocument();
      rerender(<PeopleDetailHeader {...base} adult />);
      expect(screen.getByText('R18')).toBeInTheDocument();
    });

    it('名前は truncate、タグは shrink-0 で、長い名前のほうが省略される', () => {
      render(<PeopleDetailHeader {...base} adult />);
      expect(screen.getByText('ゆうき')).toHaveClass('truncate');
      expect(screen.getByText('R18')).toHaveClass('shrink-0');
    });

    it('カバーなしでは帯用のクラスを足さない', () => {
      render(<PeopleDetailHeader {...base} adult />);
      expect(screen.getByText('R18')).not.toHaveClass('@2xl:text-on-art-danger');
    });

    it('カバーありでは @2xl 以上で帯の上用の色（scrim 地・on-art-danger）になる', () => {
      render(<PeopleDetailHeader {...base} adult coverUrl='/cover.webp' />);
      const tag = screen.getByText('R18');
      expect(tag).toHaveClass('@2xl:bg-on-art-scrim', '@2xl:text-on-art-danger');
    });

    it('publisher には adult を渡さないので出ない', () => {
      render(<PeopleDetailHeader {...base} kind='publisher' />);
      expect(screen.queryByText('R18')).not.toBeInTheDocument();
    });
  });
});
