import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { DuplicateBriefSummary } from './DuplicateBriefSummary';
import { createMockDuplicateBrief } from '@/test-utils/mockDuplicates';

describe('DuplicateBriefSummary', () => {
  it('サムネ URL が square-thumb 内の img の src に渡る', () => {
    const brief = createMockDuplicateBrief({ id: 1, thumbnailUrl: '/api/media/1/thumbnail' });
    render(<DuplicateBriefSummary brief={brief} />);

    const img = screen.getByTestId('square-thumb').querySelector('img');
    expect(img).toHaveAttribute('src', '/api/media/1/thumbnail');
  });

  it('thumbnailUrl が null なら img が無くプレースホルダーが出る', () => {
    const brief = createMockDuplicateBrief({ id: 1, thumbnailUrl: null });
    render(<DuplicateBriefSummary brief={brief} />);

    const box = screen.getByTestId('square-thumb');
    expect(box.querySelector('img')).not.toBeInTheDocument();
    expect(screen.getByTestId('content-type-placeholder')).toBeInTheDocument();
  });

  it('既定サイズ(lg)は 128px の箱', () => {
    const brief = createMockDuplicateBrief({ id: 1 });
    render(<DuplicateBriefSummary brief={brief} />);

    const box = screen.getByTestId('square-thumb').parentElement;
    expect(box).toHaveClass('w-32');
  });

  it("size='sm' は 64px の箱", () => {
    const brief = createMockDuplicateBrief({ id: 1 });
    render(<DuplicateBriefSummary brief={brief} size='sm' />);

    const box = screen.getByTestId('square-thumb').parentElement;
    expect(box).toHaveClass('w-16');
  });

  it('画像系で totalLength が正なら長さ行が出る', () => {
    const brief = createMockDuplicateBrief({ id: 1, contentTypeId: 'manga', totalLength: 214 });
    render(<DuplicateBriefSummary brief={brief} />);

    expect(screen.getByText('214 ページ')).toBeInTheDocument();
  });

  it('totalLength が 0 なら長さ行を出さない', () => {
    const brief = createMockDuplicateBrief({ id: 1, contentTypeId: 'manga', totalLength: 0 });
    render(<DuplicateBriefSummary brief={brief} />);

    expect(screen.queryByText(/ページ$/)).not.toBeInTheDocument();
  });

  it('題が title 属性つきで出て、プラットフォーム未設定を表示する', () => {
    const brief = createMockDuplicateBrief({ id: 1, title: '作品X', platformName: null });
    render(<DuplicateBriefSummary brief={brief} />);

    const heading = screen.getByText('作品X');
    expect(heading).toHaveAttribute('title', '作品X');
    expect(screen.getByText(/プラットフォーム未設定/)).toBeInTheDocument();
  });
});
