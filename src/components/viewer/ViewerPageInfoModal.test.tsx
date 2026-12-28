import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ViewerPageInfoModal } from './ViewerPageInfoModal';
import type { PageAnnotation } from '../../services/api';
import type { ContentDetailBookmark } from '../../types/ui';
import type { PageQuality } from '../../types/pageQuality';
import type { PageName } from '../../hooks/viewer/usePageMetas';

vi.mock('../../services/api', () => ({
  api: {
    getContentPageUrl: (id: number, n: number, q: string) => `/api/contents/${id}/page/${n}?q=${q}`
  }
}));
vi.mock('../common/TagCategoryBrowser', () => ({
  TagCategoryBrowser: ({
    onTagClick
  }: {
    onTagClick: (t: {
      id: number;
      name: string;
      primaryParentTitle: null;
      categoryId: null;
      parentIds: number[];
      usageCount: number;
    }) => void;
  }) => (
    <button
      type='button'
      data-testid='tag-add'
      onClick={() =>
        onTagClick({
          id: 10,
          name: 'テストタグ',
          primaryParentTitle: null,
          categoryId: null,
          parentIds: [],
          usageCount: 0
        })
      }
    >
      タグ追加
    </button>
  )
}));
vi.mock('../add-purchase/TagSelectedPanel', () => ({
  TagSelectedPanel: ({
    tags,
    onRemove
  }: {
    tags: { name: string }[];
    onRemove: (i: number) => void;
  }) => (
    <div data-testid='tag-selected'>
      {tags.map((t, i) => (
        <button key={i} type='button' onClick={() => onRemove(i)}>
          {t.name}
        </button>
      ))}
    </div>
  )
}));
vi.mock('../../contexts/useTagData', () => ({
  useTagData: () => ({ allTags: [], tagCategories: [] })
}));

function makeBm(page: number, comment: string | null = null): ContentDetailBookmark {
  return {
    id: page * 10,
    fileIndex: 0,
    positionStart: page,
    positionEnd: null,
    comment,
    createdAt: ''
  };
}
function makeAnn(page: number, score: number | null = null): PageAnnotation {
  return { page, score, tags: [] };
}

const defaultProps = {
  open: true,
  onOpenChange: vi.fn(),
  page: 5,
  contentId: 1,
  pageQuality: 'original' as PageQuality,
  pageNames: new Map<number, PageName>(),
  annotation: undefined,
  bookmark: undefined,
  onSaveAnnotation: vi.fn().mockResolvedValue(undefined),
  onAddBookmark: vi.fn().mockResolvedValue(undefined),
  onUpdateBookmark: vi.fn().mockResolvedValue(undefined),
  onDeleteBookmark: vi.fn().mockResolvedValue(undefined)
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe('ViewerPageInfoModal', () => {
  it('ページ番号が表示される', () => {
    render(<ViewerPageInfoModal {...defaultProps} />);
    expect(screen.getByText('ページ 5')).toBeInTheDocument();
  });

  it('プレビュー画像が表示される（src にページ番号が含まれる）', () => {
    render(<ViewerPageInfoModal {...defaultProps} />);
    const img = screen.getByRole('img');
    expect(img.getAttribute('src')).toContain('/page/5');
  });

  it('pageNames にエントリ名があれば表示する', () => {
    const pageNames = new Map<number, PageName>([[5, { container: '1.cbz', entry: '005.jpg' }]]);
    render(<ViewerPageInfoModal {...defaultProps} pageNames={pageNames} />);
    expect(screen.getByText('005.jpg')).toBeInTheDocument();
  });

  it('entry が null ならコンテナ名を表示する', () => {
    const pageNames = new Map<number, PageName>([[5, { container: 'page.png', entry: null }]]);
    render(<ViewerPageInfoModal {...defaultProps} pageNames={pageNames} />);
    expect(screen.getByText('page.png')).toBeInTheDocument();
  });

  it('bookmark なしの場合タイトルが「ブックマークを追加」になる', () => {
    render(<ViewerPageInfoModal {...defaultProps} />);
    expect(screen.getByText('ブックマークを追加')).toBeInTheDocument();
  });

  it('bookmark ありの場合タイトルが「ブックマーク編集」になる', () => {
    render(<ViewerPageInfoModal {...defaultProps} bookmark={makeBm(5, 'コメント')} />);
    expect(screen.getByText('ブックマーク編集')).toBeInTheDocument();
  });

  it('コメント入力欄が常時表示される（チェックボックス不要）', () => {
    render(<ViewerPageInfoModal {...defaultProps} />);
    expect(screen.getByPlaceholderText('コメント（任意）')).toBeInTheDocument();
  });

  it('bookmark があればコメントが入力欄に表示される', () => {
    render(<ViewerPageInfoModal {...defaultProps} bookmark={makeBm(5, 'コメントです')} />);
    expect(screen.getByPlaceholderText('コメント（任意）')).toHaveValue('コメントです');
  });

  it('保存：ブックマークなし → onAddBookmark が呼ばれる', async () => {
    const onAddBookmark = vi.fn().mockResolvedValue(undefined);
    render(<ViewerPageInfoModal {...defaultProps} onAddBookmark={onAddBookmark} />);
    fireEvent.click(screen.getByText('保存'));
    await waitFor(() => expect(onAddBookmark).toHaveBeenCalledWith(5, undefined));
  });

  it('保存：ブックマークなし・コメントあり → onAddBookmark にコメントが渡る', async () => {
    const onAddBookmark = vi.fn().mockResolvedValue(undefined);
    render(<ViewerPageInfoModal {...defaultProps} onAddBookmark={onAddBookmark} />);
    fireEvent.change(screen.getByPlaceholderText('コメント（任意）'), {
      target: { value: '新しいコメント' }
    });
    fireEvent.click(screen.getByText('保存'));
    await waitFor(() => expect(onAddBookmark).toHaveBeenCalledWith(5, '新しいコメント'));
  });

  it('保存：ブックマークあり → onUpdateBookmark が呼ばれる', async () => {
    const onUpdateBookmark = vi.fn().mockResolvedValue(undefined);
    render(
      <ViewerPageInfoModal
        {...defaultProps}
        bookmark={makeBm(5, '旧')}
        onUpdateBookmark={onUpdateBookmark}
      />
    );
    fireEvent.change(screen.getByPlaceholderText('コメント（任意）'), { target: { value: '新' } });
    fireEvent.click(screen.getByText('保存'));
    await waitFor(() => expect(onUpdateBookmark).toHaveBeenCalledWith(50, '新'));
  });

  it('保存：annotation の score/tags が onSaveAnnotation に渡る', async () => {
    const onSaveAnnotation = vi.fn().mockResolvedValue(undefined);
    render(
      <ViewerPageInfoModal
        {...defaultProps}
        annotation={makeAnn(5, 3)}
        onSaveAnnotation={onSaveAnnotation}
      />
    );
    fireEvent.click(screen.getByTestId('tag-add'));
    fireEvent.click(screen.getByText('保存'));
    await waitFor(() =>
      expect(onSaveAnnotation).toHaveBeenCalledWith(
        5,
        expect.objectContaining({
          tags: expect.arrayContaining([expect.objectContaining({ name: 'テストタグ' })])
        })
      )
    );
  });

  it('キャンセルで onOpenChange(false) が呼ばれる', () => {
    const onOpenChange = vi.fn();
    render(<ViewerPageInfoModal {...defaultProps} onOpenChange={onOpenChange} />);
    fireEvent.click(screen.getByText('キャンセル'));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('タグを追加するとタグリセットボタンが表示される', () => {
    render(<ViewerPageInfoModal {...defaultProps} />);
    expect(screen.queryByLabelText('タグをリセット')).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId('tag-add'));
    expect(screen.getByLabelText('タグをリセット')).toBeInTheDocument();
  });

  it('タグリセットボタンを押すとタグが初期状態に戻る', () => {
    render(<ViewerPageInfoModal {...defaultProps} />); // 初期タグなし
    fireEvent.click(screen.getByTestId('tag-add')); // タグ追加
    expect(screen.getByText('テストタグ')).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('タグをリセット'));
    expect(screen.queryByText('テストタグ')).not.toBeInTheDocument();
  });

  it('コメントを変更するとブックマークリセットボタンが表示される', () => {
    render(<ViewerPageInfoModal {...defaultProps} />); // 初期: コメントなし
    expect(screen.queryByLabelText('ブックマークをリセット')).not.toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText('コメント（任意）'), {
      target: { value: 'テスト' }
    });
    expect(screen.getByLabelText('ブックマークをリセット')).toBeInTheDocument();
  });

  it('ブックマークリセットボタンを押すとコメントが初期状態に戻る', () => {
    render(<ViewerPageInfoModal {...defaultProps} bookmark={makeBm(5, '元のコメント')} />);
    fireEvent.change(screen.getByPlaceholderText('コメント（任意）'), {
      target: { value: '変更後' }
    });
    expect(screen.getByPlaceholderText('コメント（任意）')).toHaveValue('変更後');
    fireEvent.click(screen.getByLabelText('ブックマークをリセット'));
    expect(screen.getByPlaceholderText('コメント（任意）')).toHaveValue('元のコメント');
  });
});
