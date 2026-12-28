import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

const mockNavigate = vi.fn();
vi.mock('react-router-dom', () => ({
  useNavigate: () => mockNavigate
}));

const mockEnqueueFromDetail = vi.fn();
const mockCanEnqueue = vi.fn(() => true);
vi.mock('./useEnqueueContent', () => ({
  useEnqueueContent: () => ({
    enqueueFromDetail: mockEnqueueFromDetail,
    canEnqueue: mockCanEnqueue
  })
}));

import { useDetailReadActions } from './useDetailReadActions';
import { createMockContentDetail } from '../test-utils/mockContentDetail';
import type { ContentDetail } from '../types/ui';

const file = (fileIndex: number, fileName: string, length: number | null = null) =>
  ({ fileIndex, fileName, length, fileSize: null }) as never;
const prog = (fileIndex: number, position: number) =>
  ({ fileIndex, position, isFinished: false }) as never;

function run(over: Partial<ContentDetail> = {}, selectedId?: number) {
  const content = createMockContentDetail({ id: 1, ...over });
  return renderHook(() => useDetailReadActions(content, selectedId)).result;
}

describe('useDetailReadActions', () => {
  beforeEach(() => {
    mockNavigate.mockClear();
    mockEnqueueFromDetail.mockClear();
    mockCanEnqueue.mockReturnValue(true);
  });

  describe('主ボタンの文言', () => {
    it('画像で進捗なしなら「読む」', () => {
      const r = run({ contentTypeId: 'manga', totalPages: 30 });
      expect(r.current.primaryLabel).toBe('読む');
    });

    it('画像で途中まで進んでいれば「再開」', () => {
      const r = run({ contentTypeId: 'manga', totalPages: 30, progress: [prog(0, 5)] });
      expect(r.current.primaryLabel).toBe('再開');
    });

    it('動画で進捗なしなら「再生」', () => {
      const r = run({ contentTypeId: 'video', files: [file(0, 'a.mp4')] });
      expect(r.current.primaryLabel).toBe('再生');
    });

    it('動画で途中まで進んでいれば「続きから」', () => {
      const r = run({ contentTypeId: 'video', files: [file(0, 'a.mp4')], progress: [prog(0, 90)] });
      expect(r.current.primaryLabel).toBe('続きから');
    });

    // 1ページ目は「まだ読んでいない」。ここを再開扱いにすると ?page=1 が付く
    it('画像で position=1 は再開にしない', () => {
      const r = run({ contentTypeId: 'manga', totalPages: 30, progress: [prog(0, 1)] });
      expect(r.current.primaryLabel).toBe('読む');
      expect(r.current.isResume).toBe(false);
    });
  });

  describe('押せるかどうか', () => {
    it('画像はページ数があれば押せる', () => {
      expect(run({ contentTypeId: 'manga', totalPages: 30 }).current.canRead).toBe(true);
    });

    it('画像でページ数 0 なら押せない', () => {
      expect(run({ contentTypeId: 'manga', totalPages: 0 }).current.canRead).toBe(false);
    });

    it('音声はファイルが無ければ押せない', () => {
      expect(run({ contentTypeId: 'audio', files: [] }).current.canRead).toBe(false);
    });

    // Web 小説はファイル実体を持たない
    it('文章は epub / txt を持たなければ押せない（記事も無い場合）', () => {
      expect(run({ contentTypeId: 'novel', files: [] }).current.canRead).toBe(false);
    });

    it('文章でも epub があれば押せる', () => {
      const r = run({ contentTypeId: 'novel', files: [file(0, 'book.epub')] });
      expect(r.current.canRead).toBe(true);
    });
  });

  describe('どこへ飛ぶか', () => {
    const member = (id: number, contentTypeId: string) =>
      ({
        id,
        title: '',
        label: null,
        contentTypeId,
        thumbnailUrl: null,
        isMain: id === 1
      }) as never;

    it('画像で再開なら ?page= が付く', () => {
      const r = run({ contentTypeId: 'manga', totalPages: 30, progress: [prog(0, 5)] });
      act(() => r.current.read());
      expect(mockNavigate).toHaveBeenCalledWith(expect.stringContaining('page=5'));
    });

    it('画像で未読なら ?page= を付けない', () => {
      const r = run({ contentTypeId: 'manga', totalPages: 30 });
      act(() => r.current.read());
      expect(mockNavigate).toHaveBeenCalledWith(expect.not.stringContaining('page='));
    });

    // 動画と文章は進捗から自動復帰するのでクエリを付けない
    it('動画はクエリ無しで開く', () => {
      const r = run({
        contentTypeId: 'video',
        files: [file(0, 'a.mp4')],
        progress: [prog(0, 90)]
      });
      act(() => r.current.read());
      expect(mockNavigate).toHaveBeenCalledWith('/contents/1/view');
    });

    it('音声の複数トラックは ?file= と ?t= を付ける', () => {
      const r = run({
        contentTypeId: 'audio',
        files: [file(0, 'a.mp3'), file(1, 'b.mp3')],
        progress: [prog(0, 10), prog(1, 3000)]
      });
      act(() => r.current.read());
      const url = mockNavigate.mock.calls[0][0] as string;
      expect(url).toContain('file=1');
      expect(url).toContain('t=3000');
    });

    it('音声が単一トラックならクエリ無し（自動再開に任せる）', () => {
      const r = run({
        contentTypeId: 'audio',
        files: [file(0, 'a.mp3')],
        progress: [prog(0, 3000)]
      });
      act(() => r.current.read());
      expect(mockNavigate).toHaveBeenCalledWith('/contents/1/view');
    });

    // 記事がビューアーを横取りしないこと。実体があるならそちらが優先
    it('ビューアーで開けるなら記事があってもビューアーへ', () => {
      const r = run({
        contentTypeId: 'video',
        files: [file(0, 'a.mp4')],
        variantGroup: [member(1, 'video'), member(5, 'article')]
      });
      act(() => r.current.read());
      expect(mockNavigate).toHaveBeenCalledWith('/contents/1/view');
    });

    // childVariants は進捗を持たない。親の進捗で位置を決めると別物のページを指す
    it('記事そのものはビューアーで開く（本文ファイルが無くても押せる）', () => {
      const r = run({ contentTypeId: 'article', files: [] });
      expect(r.current.canRead).toBe(true);
      act(() => r.current.read());
      expect(mockNavigate).toHaveBeenCalledWith('/contents/1/view');
    });

    it('本体が読めない形式で家族に記事の子がいれば、先頭の記事の子を開く', () => {
      const r = run({
        contentTypeId: 'game',
        variantGroup: [member(1, 'game'), member(5, 'article'), member(6, 'article')]
      });
      expect(r.current.canRead).toBe(true);
      act(() => r.current.read());
      expect(mockNavigate).toHaveBeenCalledWith('/contents/5/view');
    });

    it('本体が読めるなら家族に記事がいても本体を開く', () => {
      const r = run({
        contentTypeId: 'manga',
        totalPages: 3,
        variantGroup: [member(1, 'manga'), member(5, 'article')]
      });
      act(() => r.current.read());
      expect(mockNavigate).toHaveBeenCalledWith('/contents/1/view');
    });

    it('記事の子を選んでいる間はその記事のビューアーを開く', () => {
      const r = run(
        {
          contentTypeId: 'manga',
          totalPages: 30,
          progress: [prog(0, 5)],
          variantGroup: [member(1, 'manga'), member(5, 'article')]
        },
        5
      );
      act(() => r.current.read());
      expect(mockNavigate).toHaveBeenCalledWith('/contents/5/view');
    });

    it('バリアントを選んでいる間はその実体を再開位置なしで開く', () => {
      const r = run({ contentTypeId: 'manga', totalPages: 30, progress: [prog(0, 5)] }, 2);
      act(() => r.current.read());
      expect(mockNavigate).toHaveBeenCalledWith('/contents/2/view');
    });

    it('最初からは ?restart=1 を付ける', () => {
      const r = run({ contentTypeId: 'video', files: [file(0, 'a.mp4')] });
      act(() => r.current.readFromStart());
      expect(mockNavigate).toHaveBeenCalledWith(expect.stringContaining('restart=1'));
    });
  });

  describe('付帯する操作', () => {
    it('「最初から」は時間物で途中まで進んでいるときだけ出す', () => {
      expect(
        run({ contentTypeId: 'video', files: [file(0, 'a.mp4')], progress: [prog(0, 90)] }).current
          .showRestart
      ).toBe(true);
      expect(run({ contentTypeId: 'video', files: [file(0, 'a.mp4')] }).current.showRestart).toBe(
        false
      );
      expect(
        run({ contentTypeId: 'manga', totalPages: 30, progress: [prog(0, 5)] }).current.showRestart
      ).toBe(false);
    });

    it('キューに追加できるかは useEnqueueContent の判断に従う', () => {
      mockCanEnqueue.mockReturnValue(false);
      expect(
        run({ contentTypeId: 'audio', files: [file(0, 'a.mp3')] }).current.showAddToQueue
      ).toBe(false);
    });

    it('enqueue はその作品を渡して呼ぶ', () => {
      const r = run({ contentTypeId: 'audio', files: [file(0, 'a.mp3')] });
      act(() => r.current.enqueue());
      expect(mockEnqueueFromDetail).toHaveBeenCalledWith(expect.objectContaining({ id: 1 }));
    });
  });
});
