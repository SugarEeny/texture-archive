import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { resetRowSwipeStoreForTest } from '../../../hooks/rowSwipeOpenStore';
import { ExistingPdfGroup } from './ExistingPdfGroup';

function stubTouch() {
  resetRowSwipeStoreForTest();
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: query === '(hover: none)',
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn()
    }))
  );
}

describe('ExistingPdfGroup', () => {
  const defaultProps = {
    fileName: 'book.pdf',
    pageCount: 3,
    isDeleted: false,
    isCollapsed: false,
    onDelete: vi.fn(),
    onRestore: vi.fn(),
    onToggle: vi.fn()
  };

  it('ページ 1〜N 行が表示される', () => {
    render(<ExistingPdfGroup {...defaultProps} />);
    expect(screen.getByText('ページ 1')).toBeInTheDocument();
    expect(screen.getByText('ページ 2')).toBeInTheDocument();
    expect(screen.getByText('ページ 3')).toBeInTheDocument();
  });

  it('isCollapsed=true のとき各ページ行は非表示', () => {
    render(<ExistingPdfGroup {...defaultProps} isCollapsed={true} />);
    expect(screen.queryByText('ページ 1')).not.toBeInTheDocument();
  });

  it('サムネ未設定時: シングルクリックで onSetThumbnailFromPage が呼ばれる', async () => {
    const onSetThumbnailFromPage = vi.fn();
    render(
      <ExistingPdfGroup
        {...defaultProps}
        thumbnailContentId={42}
        hasThumbnail={false}
        onSetThumbnailFromPage={onSetThumbnailFromPage}
      />
    );
    const rows = screen.getAllByTestId('existing-entry-row');
    await userEvent.click(rows[1]); // ページ 2
    expect(onSetThumbnailFromPage).toHaveBeenCalledWith(
      2,
      '/api/contents/42/page/2?q=light',
      'ページ 2'
    );
  });

  it('サムネ設定済み: シングルクリックでは呼ばれない', async () => {
    const onSetThumbnailFromPage = vi.fn();
    render(
      <ExistingPdfGroup
        {...defaultProps}
        thumbnailContentId={42}
        hasThumbnail={true}
        onSetThumbnailFromPage={onSetThumbnailFromPage}
      />
    );
    const rows = screen.getAllByTestId('existing-entry-row');
    await userEvent.click(rows[0]);
    expect(onSetThumbnailFromPage).not.toHaveBeenCalled();
  });

  it('サムネ設定済み: ダブルクリックで onSetThumbnailFromPage が呼ばれる（上書き）', async () => {
    const onSetThumbnailFromPage = vi.fn();
    render(
      <ExistingPdfGroup
        {...defaultProps}
        thumbnailContentId={42}
        hasThumbnail={true}
        onSetThumbnailFromPage={onSetThumbnailFromPage}
      />
    );
    const rows = screen.getAllByTestId('existing-entry-row');
    await userEvent.dblClick(rows[2]); // ページ 3
    expect(onSetThumbnailFromPage).toHaveBeenCalledWith(
      3,
      '/api/contents/42/page/3?q=light',
      'ページ 3'
    );
  });

  it('thumbnailEntryName と一致するページに CheckCircle2 が表示される', () => {
    render(
      <ExistingPdfGroup
        {...defaultProps}
        thumbnailContentId={42}
        thumbnailEntryName='ページ 2'
        hasThumbnail={true}
      />
    );
    expect(screen.getByTestId('thumbnail-inline-icon')).toBeInTheDocument();
  });

  it('サイズ列に「0 B」は表示されない', () => {
    render(<ExistingPdfGroup {...defaultProps} />);
    expect(screen.queryByText('0 B')).not.toBeInTheDocument();
  });
});

describe('ExistingPdfGroup — タッチ端末', () => {
  beforeEach(stubTouch);
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  const props = {
    fileName: 'book.pdf',
    pageCount: 3,
    isDeleted: false,
    isCollapsed: false,
    onDelete: vi.fn(),
    onRestore: vi.fn(),
    onToggle: vi.fn(),
    thumbnailContentId: 42,
    hasThumbnail: false
  };

  it('タップでは onSetThumbnailFromPage を呼ばず、サムネボタンで呼ぶ', async () => {
    const onSetThumbnailFromPage = vi.fn();
    render(<ExistingPdfGroup {...props} onSetThumbnailFromPage={onSetThumbnailFromPage} />);
    await userEvent.click(screen.getAllByTestId('existing-entry-row')[1]);
    expect(onSetThumbnailFromPage).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'サムネイルに設定 ページ 2' }));
    expect(onSetThumbnailFromPage).toHaveBeenCalledWith(
      2,
      '/api/contents/42/page/2?q=light',
      'ページ 2'
    );
  });

  it('見出しは削除ボタンのみ・削除予定ならスワイプ不可で復元が出る・タップで開閉する', async () => {
    const onDelete = vi.fn();
    const onToggle = vi.fn();
    const { rerender } = render(
      <ExistingPdfGroup {...props} onDelete={onDelete} onToggle={onToggle} />
    );
    await userEvent.click(screen.getByTestId('existing-archive-header'));
    expect(onToggle).toHaveBeenCalledOnce();
    await userEvent.click(screen.getByRole('button', { name: '削除 book.pdf' }));
    expect(onDelete).toHaveBeenCalledOnce();
    rerender(<ExistingPdfGroup {...props} isDeleted />);
    expect(screen.getByTestId('existing-archive-header').hasAttribute('data-swipe-row')).toBe(
      false
    );
    expect(screen.getByRole('button', { name: '復元 book.pdf' })).toBeInTheDocument();
  });
});
