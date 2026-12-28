import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act, waitFor } from '@testing-library/react';
import { useVideoBookmarkModals } from './useVideoBookmarkModals';
import type { ContentDetailBookmark } from '../../types/ui';
import { resetVideoListPanelForTest } from '../../utils/videoListPanelStore';

// ── モック ───────────────────────────────────────────────────────────────────

const mockAddBookmark = vi.fn();
const mockUpdateBookmark = vi.fn();
const mockDeleteBookmark = vi.fn();
const mockSaveMomentAnnotation = vi.fn();

vi.mock('../../services/api', () => ({
  api: {
    addBookmark: (...args: unknown[]) => mockAddBookmark(...args),
    updateBookmark: (...args: unknown[]) => mockUpdateBookmark(...args),
    deleteBookmark: (...args: unknown[]) => mockDeleteBookmark(...args),
    saveMomentAnnotation: (...args: unknown[]) => mockSaveMomentAnnotation(...args)
  }
}));

vi.mock('./useVideoMomentAnnotations', () => ({
  useVideoMomentAnnotations: () => ({
    annotations: new Map(),
    save: mockSaveMomentAnnotation
  })
}));

// ── helper ──────────────────────────────────────────────────────────────────

function makeBm(id: number, fileIndex: number, start: number): ContentDetailBookmark {
  return { id, fileIndex, positionStart: start, positionEnd: null, comment: null, createdAt: '' };
}

function makeVideoRef(currentTime = 5.0) {
  return { current: { currentTime } } as React.RefObject<HTMLVideoElement>;
}

function makeMa() {
  return { annotations: new Map(), save: mockSaveMomentAnnotation };
}

beforeEach(() => {
  vi.clearAllMocks();
  // 一覧の開閉/タブはモジュールストアに持っているためテストごとに初期化する
  resetVideoListPanelForTest();
});
afterEach(() => vi.restoreAllMocks());

// ── テスト ──────────────────────────────────────────────────────────────────

describe('useVideoBookmarkModals: bookmarks は現在 fileIndex のみを返す', () => {
  it('fileIndex=0 の場合、fileIndex=1 のブックマークは含まれない', () => {
    const initial = [makeBm(1, 0, 2000), makeBm(2, 1, 2000), makeBm(3, 0, 5000)];
    const { result } = renderHook(() =>
      useVideoBookmarkModals(10, initial, makeVideoRef(), 0, makeMa())
    );
    const ids = result.current.bookmarks.map((b) => b.id);
    expect(ids).toEqual([1, 3]);
  });

  it('fileIndex=1 に切り替えると fileIndex=1 のブックマークだけ返す', () => {
    const initial = [makeBm(1, 0, 2000), makeBm(2, 1, 2000), makeBm(3, 1, 8000)];
    const { result } = renderHook(() =>
      useVideoBookmarkModals(10, initial, makeVideoRef(), 1, makeMa())
    );
    const ids = result.current.bookmarks.map((b) => b.id);
    expect(ids).toEqual([2, 3]);
  });
});

// ── ブラウザ戻るボタン（useBrowserBackDismiss 統合） ─────────────────────────

describe('useVideoBookmarkModals: ブラウザ戻るボタンでモーダルを閉じる', () => {
  // 実履歴で検証する（jsdom 28 の history.back() は本物の非同期移動）。
  // 巻き戻しの go は microtask 遅延なので、同期の spy では数えられない
  const depth = () => (history.state as { __modalDepth?: number } | null)?.__modalDepth ?? 0;
  const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 20)));

  beforeEach(() => {
    history.pushState({}, '');
  });

  it('openInfo 呼び出しで履歴が 1 段積まれる', () => {
    const { result } = renderHook(() =>
      useVideoBookmarkModals(10, [], makeVideoRef(), 0, makeMa())
    );
    const lengthBefore = history.length;
    act(() => result.current.openInfo());
    expect(history.length).toBe(lengthBefore + 1);
    expect(depth()).toBe(1);
  });

  it('openList 呼び出しで履歴が 1 段積まれる', () => {
    const { result } = renderHook(() =>
      useVideoBookmarkModals(10, [], makeVideoRef(), 0, makeMa())
    );
    act(() => result.current.openList());
    expect(depth()).toBe(1);
  });

  it('infoOpen 中に戻ると infoOpen が false になる', async () => {
    const { result } = renderHook(() =>
      useVideoBookmarkModals(10, [], makeVideoRef(), 0, makeMa())
    );
    act(() => result.current.openInfo());
    expect(result.current.infoOpen).toBe(true);

    act(() => history.back());
    await waitFor(() => expect(result.current.infoOpen).toBe(false));
  });

  it('listOpen 中に戻ると listOpen が false になる', async () => {
    const { result } = renderHook(() =>
      useVideoBookmarkModals(10, [], makeVideoRef(), 0, makeMa())
    );
    act(() => result.current.openList());
    expect(result.current.listOpen).toBe(true);

    act(() => history.back());
    await waitFor(() => expect(result.current.listOpen).toBe(false));
  });

  it('openEdit（一覧→編集遷移）では履歴が積み増されず、巻き戻しも起きない', async () => {
    const bookmark = makeBm(1, 0, 3000);
    const { result } = renderHook(() =>
      useVideoBookmarkModals(10, [bookmark], makeVideoRef(), 0, makeMa())
    );
    act(() => result.current.openList());
    const lengthAfterList = history.length;

    // 一覧を閉じて編集を開く（anyModalOpen は true→true のまま。同じ commit なのでエントリを使い回す）
    act(() => result.current.openEdit(bookmark));
    await settle();

    expect(history.length).toBe(lengthAfterList);
    expect(depth()).toBe(1);
    expect(result.current.infoOpen).toBe(true);
    expect(result.current.listOpen).toBe(false);
  });

  it('外部クローズ（setInfoOpen(false)）で積んだ段が巻き戻る', async () => {
    const { result } = renderHook(() =>
      useVideoBookmarkModals(10, [], makeVideoRef(), 0, makeMa())
    );
    act(() => result.current.openInfo());
    expect(depth()).toBe(1);

    act(() => result.current.setInfoOpen(false));

    await waitFor(() => expect(depth()).toBe(0));
  });
});

// ── listTab ───────────────────────────────────────────────────────────────────

describe('useVideoBookmarkModals: listTab', () => {
  it('openList() のデフォルト tab は "files"', () => {
    const { result } = renderHook(() =>
      useVideoBookmarkModals(10, [], makeVideoRef(), 0, makeMa())
    );
    act(() => result.current.openList());
    expect(result.current.listTab).toBe('files');
  });

  it('openList("bookmarks") で listTab が "bookmarks" になる', () => {
    const { result } = renderHook(() =>
      useVideoBookmarkModals(10, [], makeVideoRef(), 0, makeMa())
    );
    act(() => result.current.openList('bookmarks'));
    expect(result.current.listTab).toBe('bookmarks');
  });

  it('setListTab でアクティブタブを変更できる', () => {
    const { result } = renderHook(() =>
      useVideoBookmarkModals(10, [], makeVideoRef(), 0, makeMa())
    );
    act(() => result.current.openList('files'));
    act(() => result.current.setListTab('bookmarks'));
    expect(result.current.listTab).toBe('bookmarks');
    expect(result.current.listOpen).toBe(true);
  });
});

// saveMoment / deleteMoment / openInfo / openEdit の中核ロジック（fileIndex 引数の受け渡し・
// positionEnd の扱い・注釈保存など）は useMomentEditor へ移設し、useMomentEditor.test.ts で検証する。
// ここでは useVideoBookmarkModals が useMomentEditor をそのまま委譲していること（bookmarks の
// 絞り込み・一覧パネル・戻るボタン連携）だけを動画固有の関心事として検証する。

describe('useVideoBookmarkModals: 一覧の開閉とタブ', () => {
  const setup = () =>
    renderHook(() => useVideoBookmarkModals(1, [], makeVideoRef(), 0, makeMa() as never));

  it('openList でタブを指定して開く', () => {
    const { result } = setup();
    act(() => result.current.openList('queue'));
    expect(result.current.listOpen).toBe(true);
    expect(result.current.listTab).toBe('queue');
  });

  it('setListTab はモーダルを開いたままタブだけ変える', () => {
    const { result } = setup();
    act(() => result.current.openList('files'));
    act(() => result.current.setListTab('bookmarks'));
    expect(result.current.listOpen).toBe(true);
    expect(result.current.listTab).toBe('bookmarks');
  });

  /**
   * 次に何が鳴るかを確かめるたびに再生が止まると、確かめるたびに再生し直すことになる。
   * 戻るボタンの結合ガード（anyModalOpen）は従来どおりキュータブも含む。
   */
  it('キュータブは自動一時停止の対象にしない', () => {
    const { result } = setup();
    act(() => result.current.openList('queue'));
    expect(result.current.autoPauseModalOpen).toBe(false);
    expect(result.current.anyModalOpen).toBe(true);
  });

  it('ファイル一覧・ブックマークは従来どおり自動一時停止する', () => {
    const { result } = setup();
    act(() => result.current.openList('files'));
    expect(result.current.autoPauseModalOpen).toBe(true);
    act(() => result.current.setListTab('bookmarks'));
    expect(result.current.autoPauseModalOpen).toBe(true);
  });
});

describe('useVideoBookmarkModals: addAt', () => {
  it('addAt を外に出し、現在ファイルの fileIndex でしおりを追加する', async () => {
    mockAddBookmark.mockResolvedValue(makeBm(80, 3, 42000));
    const { result } = renderHook(() =>
      useVideoBookmarkModals(1, [], makeVideoRef(), 3, makeMa() as never)
    );

    await act(() => result.current.addAt(42000));

    expect(mockAddBookmark).toHaveBeenCalledWith(1, 42000, undefined, undefined, 3);
    expect(result.current.bookmarks.map((b) => b.id)).toEqual([80]);
  });
});
