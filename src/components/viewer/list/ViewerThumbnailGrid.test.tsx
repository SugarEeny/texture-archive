import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ViewerThumbnailGrid } from './ViewerThumbnailGrid';

// VirtuosoGrid は jsdom で動かないため、シンプルなリストにモック
vi.mock('react-virtuoso', () => ({
  VirtuosoGrid: ({
    totalCount,
    itemContent
  }: {
    totalCount: number;
    itemContent: (i: number) => React.ReactNode;
  }) => (
    <div>
      {Array.from({ length: totalCount }, (_, i) => (
        <div key={i}>{itemContent(i)}</div>
      ))}
    </div>
  )
}));

vi.mock('../ViewerThumbnailItem', () => ({
  ViewerThumbnailItem: ({ page }: { page: number }) => (
    <div data-testid={`thumb-${page}`}>page {page}</div>
  )
}));

describe('ViewerThumbnailGrid', () => {
  it('totalPages 分のサムネイルを描画する', () => {
    render(
      <ViewerThumbnailGrid
        contentId={1}
        totalPages={3}
        currentPages={[1]}
        onGoto={vi.fn()}
        onClose={vi.fn()}
      />
    );
    expect(screen.getByTestId('thumb-1')).toBeInTheDocument();
    expect(screen.getByTestId('thumb-2')).toBeInTheDocument();
    expect(screen.getByTestId('thumb-3')).toBeInTheDocument();
  });

  it('totalPages=0 のときサムネイルを描画しない', () => {
    render(
      <ViewerThumbnailGrid
        contentId={1}
        totalPages={0}
        currentPages={[]}
        onGoto={vi.fn()}
        onClose={vi.fn()}
      />
    );
    expect(screen.queryByTestId('thumb-1')).not.toBeInTheDocument();
  });
});
