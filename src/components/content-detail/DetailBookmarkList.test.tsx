import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const mockNavigate = vi.fn();
vi.mock('react-router-dom', () => ({ useNavigate: () => mockNavigate }));

vi.mock('../../services/api', () => ({
  api: {
    getContentPageUrl: (id: number, n: number, q?: string) =>
      `/api/contents/${id}/page/${n}${q ? `?q=${q}` : ''}`,
    getVideoFrameUrl: (id: number, fileIndex: number, ms: number) =>
      `/api/contents/${id}/video/frame?fileIndex=${fileIndex}&t=${ms}`
  }
}));

import { DetailBookmarkList } from './DetailBookmarkList';
import type { ContentDetailBookmark, ContentDetailFile } from '../../types/ui';

const bookmark = (over: Partial<ContentDetailBookmark> = {}): ContentDetailBookmark => ({
  id: 1,
  fileIndex: 0,
  positionStart: 24,
  positionEnd: null,
  comment: '第2話のはじまり',
  createdAt: '2024-08-15T00:00:00.000Z',
  ...over
});

const file = (over: Partial<ContentDetailFile> = {}): ContentDetailFile => ({
  fileIndex: 0,
  fileName: 'vol1.cbz',
  length: null,
  fileSize: null,
  ...over
});

function renderList(over: Partial<Parameters<typeof DetailBookmarkList>[0]> = {}) {
  return render(
    <DetailBookmarkList
      bookmarks={[bookmark()]}
      files={[file()]}
      contentId={7}
      contentTypeId='manga'
      {...over}
    />
  );
}

describe('DetailBookmarkList', () => {
  beforeEach(() => {
    mockNavigate.mockClear();
  });

  it('コメントと作成日をキャプションに出す', () => {
    renderList();
    expect(screen.getByText('第2話のはじまり')).toBeInTheDocument();
    expect(screen.getByText('2024/08/15')).toBeInTheDocument();
  });

  it('コメントが無ければファイル名で代用する', () => {
    renderList({ bookmarks: [bookmark({ comment: null })] });
    expect(screen.getByText('vol1.cbz')).toBeInTheDocument();
  });

  describe('種別ごとの位置とサムネ', () => {
    // 以前はコメントと位置だけのリストで、しおりを付けた場面そのものは分からなかった
    it('画像はページ番号のチップとそのページの画像', () => {
      renderList();
      expect(screen.getByText('p.24')).toBeInTheDocument();
      // 4列ぶんの原寸（cbz の 1.8MB）を取りに行かない
      expect(screen.getByRole('img')).toHaveAttribute('src', '/api/contents/7/page/24?q=thumb');
    });

    it('動画は時刻のチップとそのフレーム', () => {
      renderList({
        contentTypeId: 'video',
        bookmarks: [bookmark({ positionStart: 754000 })],
        files: [file({ fileName: 'a.mp4' })]
      });
      expect(screen.getByText('12:34')).toBeInTheDocument();
      expect(screen.getByRole('img')).toHaveAttribute(
        'src',
        '/api/contents/7/video/frame?fileIndex=0&t=754000'
      );
    });

    it('範囲のしおりは開始と終了を並べる', () => {
      renderList({
        contentTypeId: 'video',
        bookmarks: [bookmark({ positionStart: 60000, positionEnd: 90000 })]
      });
      expect(screen.getByText('1:00-1:30')).toBeInTheDocument();
    });

    // 音声にフレームの概念は無い
    it('音声はサムネを取りに行かず種別プレースホルダに落ちる', () => {
      const { container } = renderList({
        contentTypeId: 'audio',
        bookmarks: [bookmark({ positionStart: 30000 })],
        files: [file({ fileName: 'a.mp3' })]
      });
      // プレースホルダ自身が role=img を持つので、要素の有無で見る
      expect(container.querySelector('img')).toBeNull();
      expect(screen.getByTestId('content-type-placeholder')).toBeInTheDocument();
    });

    // 位置は文字オフセット。人が読める数ではないので、そのまま出さない
    it('文章は位置の数を出さない', () => {
      renderList({ contentTypeId: 'novel', bookmarks: [bookmark({ positionStart: 12345 })] });
      expect(screen.queryByText('12345')).not.toBeInTheDocument();
      expect(screen.getByRole('img', { name: 'ブックマーク' })).toBeInTheDocument();
    });
  });

  describe('押したときの遷移先', () => {
    it('画像は ?page= へ', async () => {
      renderList();
      await userEvent.click(screen.getByRole('button', { name: /第2話のはじまり/ }));
      expect(mockNavigate).toHaveBeenCalledWith('/contents/7/view?page=24');
    });

    it('動画は ?file= と ?t= と ?seek= へ', async () => {
      renderList({
        contentTypeId: 'video',
        bookmarks: [bookmark({ fileIndex: 1, positionStart: 60000 })]
      });
      await userEvent.click(screen.getByRole('button', { name: /第2話のはじまり/ }));
      const url = mockNavigate.mock.calls[0][0] as string;
      expect(url).toContain('file=1');
      expect(url).toContain('t=60000');
      expect(url).toContain('seek=1');
    });

    it('文章は ?pos= へ（page とは意味が違う）', async () => {
      renderList({ contentTypeId: 'novel', bookmarks: [bookmark({ positionStart: 12345 })] });
      await userEvent.click(screen.getByRole('button', { name: /第2話のはじまり/ }));
      expect(mockNavigate).toHaveBeenCalledWith('/contents/7/view?pos=12345');
    });
  });

  describe('空のとき', () => {
    it('しおりが無ければ次の一手を出す', () => {
      renderList({ bookmarks: [] });
      expect(screen.getByText('ブックマークがありません')).toBeInTheDocument();
      expect(screen.getByText(/戻りたい場所にブックマークを付けられます/)).toBeInTheDocument();
    });

    it('bookmarks が undefined でも壊れない', () => {
      renderList({ bookmarks: undefined as never });
      expect(screen.getByText('ブックマークがありません')).toBeInTheDocument();
    });
  });
});
