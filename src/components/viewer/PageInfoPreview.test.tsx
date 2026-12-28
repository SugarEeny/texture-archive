import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { PageInfoPreview } from './PageInfoPreview';
import {
  ViewerPageSourceContext,
  type ViewerPageSourceValue
} from '../../contexts/ViewerPageSourceContext';
import type { PageName } from '../../hooks/viewer/usePageMetas';

vi.mock('../../services/api', () => ({
  api: {
    getContentPageUrl: (id: number, n: number, q: string) => `/api/contents/${id}/page/${n}?q=${q}`
  }
}));

vi.mock('../../hooks/viewer/usePageMetas', () => ({
  resolvePageLabel: (entry: string | null, container: string) => entry ?? container
}));

const emptyPageNames = new Map<number, PageName>();

describe('PageInfoPreview', () => {
  it('プレビュー画像が object-contain を持つ', () => {
    render(
      <PageInfoPreview contentId={1} page={3} pageQuality='original' pageNames={emptyPageNames} />
    );
    const img = screen.getByRole('img');
    expect(img.className).toContain('object-contain');
  });

  it('画像コンテナが SP 用固定高クラス h-[40vh] を持ち max-h-[40vh] ではない', () => {
    render(
      <PageInfoPreview contentId={1} page={3} pageQuality='original' pageNames={emptyPageNames} />
    );
    const img = screen.getByRole('img');
    const container = img.parentElement!;
    // スペース区切りのクラスとして h-[40vh] が存在し、max-h-[40vh] でないことを確認
    const classes = container.className.split(' ');
    expect(classes).toContain('h-[40vh]');
    expect(classes).not.toContain('max-h-[40vh]');
  });

  it('画像コンテナにインライン aspectRatio スタイルが存在しない（iOS 見切れ回帰防止）', () => {
    render(
      <PageInfoPreview contentId={1} page={3} pageQuality='original' pageNames={emptyPageNames} />
    );
    const img = screen.getByRole('img');
    const container = img.parentElement!;
    expect(container.style.aspectRatio).toBeFalsy();
  });

  it('pageNames にエントリ名があれば表示する', () => {
    const pageNames = new Map<number, PageName>([[3, { container: 'book.cbz', entry: '003.jpg' }]]);
    render(<PageInfoPreview contentId={1} page={3} pageQuality='original' pageNames={pageNames} />);
    expect(screen.getByText('003.jpg')).toBeInTheDocument();
  });

  it('entry が null ならコンテナ名を表示する', () => {
    const pageNames = new Map<number, PageName>([[3, { container: 'page.png', entry: null }]]);
    render(<PageInfoPreview contentId={1} page={3} pageQuality='original' pageNames={pageNames} />);
    expect(screen.getByText('page.png')).toBeInTheDocument();
  });

  it('pageNames が空なら label なし', () => {
    render(
      <PageInfoPreview contentId={1} page={3} pageQuality='original' pageNames={emptyPageNames} />
    );
    expect(screen.queryByRole('paragraph')).not.toBeInTheDocument();
  });

  it('未表示の psd ページは thumb 品質で出す（統合画像は取得しない）', () => {
    const pageSource: ViewerPageSourceValue = {
      viewFor: () => ({ kind: 'psd-placeholder', fileName: 'a.psd', meta: null }),
      reveal: vi.fn(),
      downloadUrlFor: () => null
    };
    render(
      <ViewerPageSourceContext.Provider value={pageSource}>
        <PageInfoPreview contentId={1} page={3} pageQuality='original' pageNames={emptyPageNames} />
      </ViewerPageSourceContext.Provider>
    );
    const img = screen.getByRole('img');
    expect(img.getAttribute('src')).toBe('/api/contents/1/page/3?q=thumb');
  });
});
