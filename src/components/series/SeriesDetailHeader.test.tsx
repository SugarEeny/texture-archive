import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { SeriesDetailHeader } from './SeriesDetailHeader';
import type { SeriesProfile } from '../../services/api';

const baseProfile: SeriesProfile = {
  id: 3,
  name: '星降る街の物語',
  totalCount: 8,
  imageUrl: '/cover.webp',
  finishedCount: 5,
  credits: []
};

function renderHeader(
  profile: Partial<SeriesProfile> = {},
  props: Partial<React.ComponentProps<typeof SeriesDetailHeader>> = {}
) {
  return render(
    <MemoryRouter>
      <SeriesDetailHeader profile={{ ...baseProfile, ...profile }} {...props} />
    </MemoryRouter>
  );
}

describe('SeriesDetailHeader', () => {
  it('「シリーズ」ラベル・タイトル（h1）・全N巻を表示する', () => {
    renderHeader();
    expect(screen.getByText('シリーズ')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: '星降る街の物語' })).toBeInTheDocument();
    expect(screen.getByText('全8巻')).toBeInTheDocument();
  });

  it('進捗: 「読了 5 / 8巻」と progressbar の aria・途中は bg-primary', () => {
    renderHeader();
    expect(screen.getByText('読了 5 / 8巻')).toBeInTheDocument();
    const bar = screen.getByRole('progressbar', { name: '読了' });
    expect(bar).toHaveAttribute('aria-valuenow', '5');
    expect(bar).toHaveAttribute('aria-valuemin', '0');
    expect(bar).toHaveAttribute('aria-valuemax', '8');
    expect(bar).toHaveStyle({ width: '62.5%' });
    expect(bar).toHaveClass('bg-primary');
  });

  it('全巻読了なら bg-foreground', () => {
    renderHeader({ finishedCount: 8 });
    expect(screen.getByRole('progressbar')).toHaveClass('bg-foreground');
  });

  it('totalCount が 0 なら進捗行を出さない', () => {
    renderHeader({ totalCount: 0, finishedCount: 0 });
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(screen.queryByText(/読了/)).not.toBeInTheDocument();
  });

  it('作者チップは「名前・役割」で /creators/:id、role が null なら名前だけ、出版社は /publishers/:id', () => {
    renderHeader({
      credits: [
        { kind: 'creator', id: 11, name: '宮子', role: '作者', count: 8 },
        { kind: 'creator', id: 12, name: 'ゆうき', role: null, count: 2 },
        { kind: 'publisher', id: 21, name: 'サンプル出版A', count: 8 }
      ]
    });
    expect(screen.getByRole('link', { name: '宮子・作者' })).toHaveAttribute(
      'href',
      '/creators/11'
    );
    expect(screen.getByRole('link', { name: 'ゆうき' })).toHaveAttribute('href', '/creators/12');
    expect(screen.getByRole('link', { name: 'サンプル出版A' })).toHaveAttribute(
      'href',
      '/publishers/21'
    );
  });

  it('credits が空ならチップ列を出さない', () => {
    renderHeader();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('星: onToggleFavorite が無ければ出さず、あれば反転値を通知する', async () => {
    const { unmount } = renderHeader();
    expect(screen.queryByRole('button', { name: /お気に入り/ })).not.toBeInTheDocument();
    unmount();
    const onToggle = vi.fn();
    renderHeader({}, { isFavorite: false, onToggleFavorite: onToggle });
    await userEvent.click(screen.getByRole('button', { name: 'お気に入りに追加' }));
    expect(onToggle).toHaveBeenCalledWith(true);
  });

  it('画像は object-contain の正方形（狭い 96px / @2xl 以上 160px）', () => {
    const { container } = renderHeader();
    const img = container.querySelector('img');
    expect(img).toHaveAttribute('src', '/cover.webp');
    expect(img).toHaveClass('object-contain');
    expect(img?.parentElement).toHaveClass('size-24', '@2xl:size-40');
  });

  it('imageUrl が null ならプレースホルダー、onError でも同じ枠のプレースホルダーに替わる', () => {
    const { container, unmount } = renderHeader({ imageUrl: null });
    expect(screen.getByTestId('series-cover-placeholder')).toBeInTheDocument();
    unmount();
    const r = renderHeader();
    fireEvent.error(r.container.querySelector('img')!);
    expect(r.container.querySelector('img')).toBeNull();
    expect(screen.getByTestId('series-cover-placeholder')).toBeInTheDocument();
    expect(container).toBeDefined();
  });

  it('失敗後に imageUrl が変われば画像が復帰する', () => {
    const r = renderHeader();
    fireEvent.error(r.container.querySelector('img')!);
    r.rerender(
      <MemoryRouter>
        <SeriesDetailHeader profile={{ ...baseProfile, imageUrl: '/cover2.webp' }} />
      </MemoryRouter>
    );
    expect(r.container.querySelector('img')).toHaveAttribute('src', '/cover2.webp');
  });
});
