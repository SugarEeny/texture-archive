import { describe, it, expect, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import ContentListSkeleton from './ContentListSkeleton';
import { updateContentsView, resetContentsViewStoreForTest } from '../../utils/contentsViewStore';
import { DEFAULT_CONTENTS_VIEW } from '../../utils/contentsView';
import { GALLERY_GRID_CLASS_NAME } from './GalleryGridList';

const tileWith = (showTitle: boolean) => ({ ...DEFAULT_CONTENTS_VIEW.tile, showTitle });

describe('ContentListSkeleton', () => {
  beforeEach(() => {
    resetContentsViewStoreForTest();
  });

  it('実カードと同じグリッド骨格（.ta-view-outer-pad > .ta-content-grid）を持つ', () => {
    const { container } = render(<ContentListSkeleton count={3} />);

    const root = screen.getByTestId('content-list-skeleton');
    expect(root).toHaveClass('ta-view-outer-pad');
    expect(container.querySelector('.ta-view-outer-pad > .ta-content-grid')).toBeInTheDocument();
  });

  it('count のぶんだけプレースホルダーを描画する', () => {
    render(<ContentListSkeleton count={5} />);
    expect(screen.getAllByTestId('content-list-skeleton-item')).toHaveLength(5);
  });

  it.each(['card', 'list', 'compact', 'tile'] as const)(
    'viewMode=%s でもプレースホルダーを描画する',
    (viewMode) => {
      updateContentsView({ viewMode });
      render(<ContentListSkeleton count={2} />);
      expect(screen.getAllByTestId('content-list-skeleton-item')).toHaveLength(2);
    }
  );

  it('viewMode=card はサムネ面のアスペクト比をカードに揃える', () => {
    updateContentsView({ viewMode: 'card' });
    const { container } = render(<ContentListSkeleton count={1} />);
    expect(container.querySelector('.aspect-video')).toBeInTheDocument();
  });

  it('viewMode=tile はサムネ面を正方形にしタイトル行を出さない設定に従う', () => {
    updateContentsView({ viewMode: 'tile', tile: tileWith(false) });
    const { container } = render(<ContentListSkeleton count={1} />);
    expect(container.querySelector('.aspect-square')).toBeInTheDocument();
    expect(screen.queryByTestId('content-list-skeleton-title')).not.toBeInTheDocument();
  });

  it('viewMode=tile でタイトル表示が有効ならタイトル行も出す', () => {
    updateContentsView({ viewMode: 'tile', tile: tileWith(true) });
    render(<ContentListSkeleton count={1} />);
    expect(screen.getByTestId('content-list-skeleton-title')).toBeInTheDocument();
  });

  it('layout=gallery はストアが list でもギャラリーのグリッドと正方形のサムネ面で出す', () => {
    updateContentsView({ viewMode: 'list' });
    render(<ContentListSkeleton count={2} layout='gallery' />);
    expect(screen.getAllByTestId('content-list-skeleton-gallery-thumb')).toHaveLength(2);
    const grid = screen.getByTestId('content-list-skeleton').firstElementChild;
    expect(grid?.className).toBe(GALLERY_GRID_CLASS_NAME);
  });

  it('layout=card はストアが list でもカードの形で出す', () => {
    updateContentsView({ viewMode: 'list' });
    const { container } = render(<ContentListSkeleton count={1} layout='card' />);
    expect(container.querySelector('.aspect-video')).toBeInTheDocument();
    expect(container.querySelector('.ta-view-outer-pad > .ta-content-grid')).toBeInTheDocument();
  });
  // jsdom はコンテナクエリを評価しないので、本物の行（ContentRow / ContentRowCompact）と
  // 同じ切り替えのクラスを持つかで確かめる。高さの一致は実機で測る（狭い幅: リスト 152px / コンパクト 53px）
  it('viewMode=list の行は @container で、狭い幅ではサムネ 108px と本物と同じ高さの本文に切り替わる', () => {
    updateContentsView({ viewMode: 'list' });
    render(<ContentListSkeleton count={1} />);
    expect(screen.getByTestId('content-list-skeleton-row').className).toContain('@container');
    expect(screen.getByTestId('content-list-skeleton-row-thumb').className).toContain(
      '@max-[560px]:size-27'
    );
    expect(screen.getByTestId('content-list-skeleton-row-wide').className).toContain(
      '@max-[560px]:hidden'
    );
    expect(screen.getByTestId('content-list-skeleton-row-narrow').className).toContain(
      '@max-[560px]:flex'
    );
  });

  it('viewMode=compact の行は @container で、狭い幅ではタイトルと作者の 2 行に切り替わる', () => {
    updateContentsView({ viewMode: 'compact' });
    render(<ContentListSkeleton count={1} />);
    expect(screen.getByTestId('content-list-skeleton-compact').className).toContain('@container');
    expect(screen.getByTestId('content-list-skeleton-compact-body').className).toContain(
      '@max-[560px]:flex-col'
    );
  });
});
