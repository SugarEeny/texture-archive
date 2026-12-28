import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { PeopleThumbnailCell } from './PeopleThumbnailCell';

describe('PeopleThumbnailCell', () => {
  it('サムネ画像を表示する', () => {
    render(
      <PeopleThumbnailCell
        thumbnail={{
          contentId: 1,
          contentTypeId: 'manga',
          thumbnailUrl: '/api/media/1/thumbnail',
          maturityRatingId: null
        }}
        maturityName={null}
      />
    );
    const img = screen.getByAltText('');
    expect(img).toHaveAttribute('src', '/api/media/1/thumbnail');
  });

  // リスト表示は横スクロールで最大10枚並ぶため、画面外の分はリクエストを遅らせる
  it('画像は遅延読み込みにする', () => {
    render(
      <PeopleThumbnailCell
        thumbnail={{
          contentId: 1,
          contentTypeId: 'manga',
          thumbnailUrl: '/api/media/1/thumbnail',
          maturityRatingId: null
        }}
        maturityName={null}
      />
    );
    expect(screen.getByAltText('')).toHaveAttribute('loading', 'lazy');
  });

  it('種別バッジを表示する', () => {
    render(
      <PeopleThumbnailCell
        thumbnail={{
          contentId: 1,
          contentTypeId: 'manga',
          thumbnailUrl: '/api/media/1/thumbnail',
          maturityRatingId: null
        }}
        maturityName={null}
      />
    );
    expect(screen.getByText('manga')).toBeInTheDocument();
  });

  it('maturityName がある場合は年齢区分バッジも表示する', () => {
    render(
      <PeopleThumbnailCell
        thumbnail={{
          contentId: 1,
          contentTypeId: 'manga',
          thumbnailUrl: '/api/media/1/thumbnail',
          maturityRatingId: 'r18'
        }}
        maturityName='R18'
      />
    );
    expect(screen.getByText('R18')).toBeInTheDocument();
  });

  it('サムネURLが無い場合は ContentTypePlaceholder を表示する', () => {
    render(
      <PeopleThumbnailCell
        thumbnail={{
          contentId: 1,
          contentTypeId: 'manga',
          thumbnailUrl: null,
          maturityRatingId: null
        }}
        maturityName={null}
      />
    );
    expect(screen.getByTestId('content-type-placeholder')).toBeInTheDocument();
  });

  it('className で既定の角丸を上書きできる', () => {
    const { container } = render(
      <PeopleThumbnailCell
        thumbnail={{
          contentId: 1,
          contentTypeId: 'manga',
          thumbnailUrl: '/api/media/1/thumbnail',
          maturityRatingId: null
        }}
        maturityName={null}
        className='rounded-none'
      />
    );
    expect(container.firstElementChild).toHaveClass('rounded-none');
    expect(container.firstElementChild).not.toHaveClass('rounded-lg');
  });
});
