import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { PageAttributePreviewHeader } from './PageAttributePreviewHeader';
import type { PageName } from '../../hooks/viewer/usePageMetas';

vi.mock('../../services/api', () => ({
  api: {
    getContentPageUrl: (id: number, n: number, q: string) => `/api/contents/${id}/page/${n}?q=${q}`
  }
}));

const defaultProps = {
  contentId: 1,
  page: 2,
  pageNames: new Map<number, PageName>(),
  naturalSizes: new Map<number, { width: number; height: number }>()
};

describe('PageAttributePreviewHeader', () => {
  it('ページ番号を見出しとして表示する', () => {
    render(<PageAttributePreviewHeader {...defaultProps} />);
    expect(screen.getByText('ページ 2')).toBeInTheDocument();
  });

  it('ファイル名と原寸を表示する', () => {
    render(
      <PageAttributePreviewHeader
        {...defaultProps}
        pageNames={new Map([[2, { container: null, entry: '002.jpg' }]])}
        naturalSizes={new Map([[2, { width: 800, height: 1200 }]])}
      />
    );
    expect(screen.getByText('002.jpg · 800 × 1200')).toBeInTheDocument();
  });

  it('原寸が無ければファイル名だけを表示する', () => {
    render(
      <PageAttributePreviewHeader
        {...defaultProps}
        pageNames={new Map([[2, { container: null, entry: '002.jpg' }]])}
      />
    );
    expect(screen.getByText('002.jpg')).toBeInTheDocument();
  });

  it('ファイル名が無ければ label 行を出さない', () => {
    render(<PageAttributePreviewHeader {...defaultProps} />);
    expect(screen.queryByText(/×/)).not.toBeInTheDocument();
  });

  it('プレビュー画像の src がページ番号と thumb を含む', () => {
    render(<PageAttributePreviewHeader {...defaultProps} />);
    const img = screen.getByRole('img');
    expect(img.getAttribute('src')).toContain('/page/2');
    expect(img.getAttribute('src')).toContain('q=thumb');
  });
});
