import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { ViewerPageAttributeModal } from './ViewerPageAttributeModal';
import type { PageName } from '../../hooks/viewer/usePageMetas';
import type { PageAttribute } from '../../types/pageAttribute';
import type { ComicInfo } from '../../types/comicInfo';

vi.mock('../../services/api', () => ({
  api: {
    getContentPageUrl: (id: number, n: number, q: string) => `/api/contents/${id}/page/${n}?q=${q}`
  }
}));

function makeAttr(page: number, overrides: Partial<PageAttribute> = {}): PageAttribute {
  return { page, type: null, doublePage: null, bookmark: null, ...overrides };
}
function makeComicInfo(overrides: Partial<ComicInfo> = {}): ComicInfo {
  return { direction: null, pages: [], toc: [], ...overrides };
}

const defaultProps = {
  open: true,
  onOpenChange: vi.fn(),
  page: 5,
  contentId: 1,
  naturalSizes: new Map<number, { width: number; height: number }>(),
  pageNames: new Map<number, PageName>(),
  pageAttribute: {
    value: undefined as PageAttribute | undefined,
    comicInfo: null as ComicInfo | null,
    onSave: vi.fn().mockResolvedValue(true)
  }
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe('ViewerPageAttributeModal', () => {
  it('タイトルとページ番号が表示される', () => {
    render(<ViewerPageAttributeModal {...defaultProps} />);
    // モーダルの見出し（h2）と PageAttributeSection 自身の見出しで同じ文言が2箇所に出るため役割で絞る
    expect(screen.getByRole('heading', { name: 'ページ属性' })).toBeInTheDocument();
    expect(screen.getByText('ページ 5')).toBeInTheDocument();
  });

  it('プレビュー画像が表示される（src にページ番号が含まれる）', () => {
    render(<ViewerPageAttributeModal {...defaultProps} />);
    const img = screen.getByRole('img');
    expect(img.getAttribute('src')).toContain('/page/5');
  });

  it('DB 行があれば初期値が入力欄に入る', () => {
    render(
      <ViewerPageAttributeModal
        {...defaultProps}
        pageAttribute={{
          ...defaultProps.pageAttribute,
          value: makeAttr(5, { bookmark: '第1話' })
        }}
      />
    );
    expect(screen.getByPlaceholderText('章のタイトル（目次に出ます）')).toHaveValue('第1話');
  });

  it('DB 行が無く cbz 由来の値がある時だけ注記を表示する', () => {
    const comicInfo = makeComicInfo({
      pages: [{ page: 5, type: 'FrontCover', doublePage: false }]
    });
    render(
      <ViewerPageAttributeModal
        {...defaultProps}
        pageAttribute={{ ...defaultProps.pageAttribute, comicInfo }}
      />
    );
    expect(
      screen.getByText('cbz の ComicInfo にある値: 表紙（DB に保存すると上書きされます）')
    ).toBeInTheDocument();
  });

  it('DB 行があれば cbz 由来の注記を表示しない', () => {
    const comicInfo = makeComicInfo({
      pages: [{ page: 5, type: 'FrontCover', doublePage: false }]
    });
    render(
      <ViewerPageAttributeModal
        {...defaultProps}
        pageAttribute={{
          ...defaultProps.pageAttribute,
          value: makeAttr(5, { type: 'Story' }),
          comicInfo
        }}
      />
    );
    expect(screen.queryByText(/cbz の ComicInfo にある値/)).not.toBeInTheDocument();
  });

  it('未変更で保存すると onSave を呼ばずに閉じる', async () => {
    const onSave = vi.fn().mockResolvedValue(true);
    const onOpenChange = vi.fn();
    render(
      <ViewerPageAttributeModal
        {...defaultProps}
        onOpenChange={onOpenChange}
        pageAttribute={{ ...defaultProps.pageAttribute, onSave }}
      />
    );
    fireEvent.click(screen.getByText('保存'));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(onSave).not.toHaveBeenCalled();
  });

  it('変更して保存すると3キーで onSave が呼ばれ、閉じる', async () => {
    const onSave = vi.fn().mockResolvedValue(true);
    const onOpenChange = vi.fn();
    render(
      <ViewerPageAttributeModal
        {...defaultProps}
        onOpenChange={onOpenChange}
        pageAttribute={{ ...defaultProps.pageAttribute, onSave }}
      />
    );
    fireEvent.change(screen.getByPlaceholderText('章のタイトル（目次に出ます）'), {
      target: { value: '第1話' }
    });
    fireEvent.click(screen.getByText('保存'));
    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith(5, { type: null, doublePage: null, bookmark: '第1話' })
    );
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('保存中は「保存中…」になり disabled', async () => {
    let resolveSave: (ok: boolean) => void = () => {};
    const onSave = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          resolveSave = resolve;
        })
    );
    render(
      <ViewerPageAttributeModal
        {...defaultProps}
        pageAttribute={{ ...defaultProps.pageAttribute, onSave }}
      />
    );
    fireEvent.change(screen.getByPlaceholderText('章のタイトル（目次に出ます）'), {
      target: { value: '第1話' }
    });
    fireEvent.click(screen.getByText('保存'));
    await waitFor(() => expect(screen.getByText('保存中…')).toBeInTheDocument());
    expect(screen.getByText('保存中…')).toBeDisabled();
    resolveSave(true);
  });

  it('キャンセルで onOpenChange(false) が呼ばれる', () => {
    const onOpenChange = vi.fn();
    render(<ViewerPageAttributeModal {...defaultProps} onOpenChange={onOpenChange} />);
    fireEvent.click(screen.getByText('キャンセル'));
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('変更するとフッターに「変更を戻す」ボタンが表示され、押すと初期状態に戻る', () => {
    render(
      <ViewerPageAttributeModal
        {...defaultProps}
        pageAttribute={{ ...defaultProps.pageAttribute, value: makeAttr(5, { bookmark: '元' }) }}
      />
    );
    expect(screen.queryByText('変更を戻す')).not.toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText('章のタイトル（目次に出ます）'), {
      target: { value: '変更後' }
    });
    expect(screen.getByText('変更を戻す')).toBeInTheDocument();
    fireEvent.click(screen.getByText('変更を戻す'));
    expect(screen.getByPlaceholderText('章のタイトル（目次に出ます）')).toHaveValue('元');
  });

  it('onOpenBulk を渡すと「複数ページをまとめて設定」が出て、押すと呼ばれる', () => {
    const onOpenBulk = vi.fn();
    render(<ViewerPageAttributeModal {...defaultProps} onOpenBulk={onOpenBulk} />);
    fireEvent.click(screen.getByText('複数ページをまとめて設定'));
    expect(onOpenBulk).toHaveBeenCalledTimes(1);
  });

  it('onOpenBulk が無ければ「複数ページをまとめて設定」を出さない', () => {
    render(<ViewerPageAttributeModal {...defaultProps} />);
    expect(screen.queryByText('複数ページをまとめて設定')).not.toBeInTheDocument();
  });

  // 下書きを黙って捨てない: 変更がある間は一括設定へ移れない
  it('下書きに変更がある間は「複数ページをまとめて設定」が disabled', () => {
    render(<ViewerPageAttributeModal {...defaultProps} onOpenBulk={vi.fn()} />);
    fireEvent.change(screen.getByPlaceholderText('章のタイトル（目次に出ます）'), {
      target: { value: '第1話' }
    });
    expect(screen.getByText('複数ページをまとめて設定')).toBeDisabled();
  });
});
