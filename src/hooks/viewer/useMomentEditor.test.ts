import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useMomentEditor } from './useMomentEditor';
import type { ContentDetailBookmark } from '../../types/ui';
import { resetMediaClockForTest, setMediaClock } from '../../utils/mediaClock';

// ── モック（外部依存の api のみ。ma は呼び出し元から注入される値なので直接スタブする） ──

const mockAddBookmark = vi.fn();
const mockAddTrackBookmark = vi.fn();
const mockUpdateBookmark = vi.fn();
const mockDeleteBookmark = vi.fn();

vi.mock('../../services/api', () => ({
  api: {
    addBookmark: (...args: unknown[]) => mockAddBookmark(...args),
    addTrackBookmark: (...args: unknown[]) => mockAddTrackBookmark(...args),
    updateBookmark: (...args: unknown[]) => mockUpdateBookmark(...args),
    deleteBookmark: (...args: unknown[]) => mockDeleteBookmark(...args)
  }
}));

// ── helper ──────────────────────────────────────────────────────────────────

function makeBm(
  id: number,
  fileIndex: number,
  start: number,
  end: number | null = null
): ContentDetailBookmark {
  return { id, fileIndex, positionStart: start, positionEnd: end, comment: null, createdAt: '' };
}

function makeMediaRef(currentTime = 5.0) {
  return { current: { currentTime } } as React.RefObject<HTMLMediaElement>;
}

function makeMa(saveMock = vi.fn().mockResolvedValue(undefined)) {
  return { annotations: new Map(), save: saveMock };
}

beforeEach(() => {
  vi.clearAllMocks();
  resetMediaClockForTest();
});

// ── saveMoment ───────────────────────────────────────────────────────────────

describe('useMomentEditor: saveMoment', () => {
  it('新規モーメント保存時、api.addBookmark に fileIndex が渡る', async () => {
    mockAddBookmark.mockResolvedValue(makeBm(99, 1, 4000));
    const { result } = renderHook(() => useMomentEditor(10, [], makeMediaRef(4.0), 1, makeMa()));

    await act(() =>
      result.current.saveMoment(
        4000,
        { isRange: false, startMs: 4000, endMs: 0, comment: '' },
        null,
        []
      )
    );

    // 第5引数が fileIndex=1 であること（空コメントは undefined で送る）
    expect(mockAddBookmark).toHaveBeenCalledWith(10, 4000, undefined, undefined, 1);
  });

  it('編集モードで範囲のまま保存すると updateBookmark に positionEnd(ms) が渡る', async () => {
    mockUpdateBookmark.mockResolvedValue(undefined);
    const bookmark = makeBm(5, 0, 2000, 9000);
    const { result } = renderHook(() =>
      useMomentEditor(10, [bookmark], makeMediaRef(), 0, makeMa())
    );
    act(() => result.current.openEdit(bookmark));

    await act(() =>
      result.current.saveMoment(
        2000,
        { isRange: true, startMs: 2000, endMs: 12000, comment: 'コメント' },
        null,
        []
      )
    );

    expect(mockUpdateBookmark).toHaveBeenCalledWith(10, 5, 'コメント', 12000);
  });

  it('編集モードで点にして保存すると updateBookmark に positionEnd=null が渡る', async () => {
    mockUpdateBookmark.mockResolvedValue(undefined);
    const bookmark = makeBm(5, 0, 2000, 9000); // 元は範囲
    const { result } = renderHook(() =>
      useMomentEditor(10, [bookmark], makeMediaRef(), 0, makeMa())
    );
    act(() => result.current.openEdit(bookmark));

    await act(() =>
      result.current.saveMoment(
        2000,
        { isRange: false, startMs: 2000, endMs: undefined, comment: '' },
        null,
        []
      )
    );

    expect(mockUpdateBookmark).toHaveBeenCalledWith(10, 5, null, null);
  });

  it('編集の保存は一覧（bookmarks）のコメントと positionEnd にもすぐ反映される', async () => {
    mockUpdateBookmark.mockResolvedValue(undefined);
    const bookmark = { ...makeBm(5, 0, 2000, 9000), comment: '前' };
    const { result } = renderHook(() =>
      useMomentEditor(10, [bookmark], makeMediaRef(), 0, makeMa())
    );
    act(() => result.current.openEdit(bookmark));

    await act(() =>
      result.current.saveMoment(
        2000,
        { isRange: false, startMs: 2000, endMs: undefined, comment: '後' },
        null,
        []
      )
    );

    expect(result.current.bookmarks[0]).toMatchObject({ id: 5, comment: '後', positionEnd: null });
  });

  it('曲単体の編集の保存も一覧のコメントへすぐ反映される', async () => {
    mockUpdateBookmark.mockResolvedValue(undefined);
    const bookmark = { ...makeBm(7, 2, 0), kind: 'file' as const, comment: '前' };
    const { result } = renderHook(() =>
      useMomentEditor(10, [bookmark], makeMediaRef(), 0, makeMa())
    );
    act(() => result.current.openEdit(bookmark));

    await act(() =>
      result.current.saveMoment(
        0,
        { isRange: false, startMs: 0, endMs: undefined, comment: '後' },
        null,
        []
      )
    );

    expect(result.current.bookmarks[0]).toMatchObject({ id: 7, comment: '後', positionEnd: null });
  });

  it('編集の保存に失敗したら一覧は元のまま・エラーは呼び出し元へ投げる', async () => {
    mockUpdateBookmark.mockRejectedValue(new Error('500'));
    const bookmark = { ...makeBm(5, 0, 2000), comment: '前' };
    const { result } = renderHook(() =>
      useMomentEditor(10, [bookmark], makeMediaRef(), 0, makeMa())
    );
    act(() => result.current.openEdit(bookmark));

    await expect(
      act(() =>
        result.current.saveMoment(
          2000,
          { isRange: false, startMs: 2000, endMs: undefined, comment: '後' },
          null,
          []
        )
      )
    ).rejects.toThrow('500');
    expect(result.current.bookmarks[0].comment).toBe('前');
  });

  it('保存時に注釈（score・tags）が同じ ms で ma.save に渡る', async () => {
    mockAddBookmark.mockResolvedValue(makeBm(1, 2, 3000));
    const maSave = vi.fn().mockResolvedValue(undefined);
    const { result } = renderHook(() => useMomentEditor(10, [], makeMediaRef(), 2, makeMa(maSave)));

    await act(() =>
      result.current.saveMoment(
        3000,
        { isRange: false, startMs: 3000, endMs: undefined, comment: '' },
        4,
        [{ id: 1, name: 'タグ' }]
      )
    );

    expect(maSave).toHaveBeenCalledWith(2, 3000, { score: 4, tags: [{ id: 1, name: 'タグ' }] });
  });
});

// ── addAt ────────────────────────────────────────────────────────────────────

describe('useMomentEditor: addAt', () => {
  it('addAt(42000) は fileIndex 付きで api.addBookmark を呼び、一覧に載る', async () => {
    mockAddBookmark.mockResolvedValue(makeBm(50, 2, 42000));
    const { result } = renderHook(() => useMomentEditor(10, [], makeMediaRef(), 2, makeMa()));

    await act(() => result.current.addAt(42000));

    expect(mockAddBookmark).toHaveBeenCalledWith(10, 42000, undefined, undefined, 2);
    expect(result.current.bookmarks.map((b) => b.id)).toEqual([50]);
  });

  it('editingBookmark が残っていても更新 API は呼ばない', async () => {
    mockAddBookmark.mockResolvedValue(makeBm(51, 0, 42000));
    const bookmark = makeBm(5, 0, 2000);
    const { result } = renderHook(() =>
      useMomentEditor(10, [bookmark], makeMediaRef(), 0, makeMa())
    );
    act(() => result.current.openEdit(bookmark));

    await act(() => result.current.addAt(42000));

    expect(mockUpdateBookmark).not.toHaveBeenCalled();
    expect(mockAddBookmark).toHaveBeenCalledTimes(1);
    expect(result.current.editingBookmark?.id).toBe(5);
  });
});

// ── deleteMoment ───────────────────────────────────────────────────────────

describe('useMomentEditor: deleteMoment', () => {
  it('しおり削除(api.deleteBookmark)と注釈クリア(ma.save)を両方呼ぶ', async () => {
    mockDeleteBookmark.mockResolvedValue(undefined);
    const maSave = vi.fn().mockResolvedValue(undefined);
    const bookmark = makeBm(7, 1, 6000);
    const { result } = renderHook(() =>
      useMomentEditor(10, [bookmark], makeMediaRef(), 1, makeMa(maSave))
    );

    await act(() => result.current.deleteMoment(bookmark));

    expect(mockDeleteBookmark).toHaveBeenCalledWith(10, 7);
    expect(maSave).toHaveBeenCalledWith(1, 6000, { score: null, tags: [] });
  });
});

// ── openInfo / openEdit ──────────────────────────────────────────────────────

describe('useMomentEditor: openInfo / openEdit', () => {
  it('openInfo で現在位置(秒→ms四捨五入)が startMs に入り、編集対象が null になる', () => {
    const bookmark = makeBm(1, 0, 1000);
    const { result } = renderHook(() =>
      useMomentEditor(10, [bookmark], makeMediaRef(2.0006), 0, makeMa())
    );
    // 先に編集モードにしておき、openInfo で新規モードへ戻ることを確認する
    act(() => result.current.openEdit(bookmark));

    act(() => result.current.openInfo());

    expect(result.current.startMs).toBe(2001);
    expect(result.current.editingBookmark).toBeNull();
    expect(result.current.infoOpen).toBe(true);
  });

  it('openEdit で startMs=bookmark.positionStart・編集対象・infoOpen が更新される（一覧パネルには触らない）', () => {
    const bookmark = makeBm(3, 0, 7000);
    const { result } = renderHook(() =>
      useMomentEditor(10, [bookmark], makeMediaRef(), 0, makeMa())
    );

    act(() => result.current.openEdit(bookmark));

    expect(result.current.startMs).toBe(7000);
    expect(result.current.editingBookmark).toEqual(bookmark);
    expect(result.current.infoOpen).toBe(true);
  });
});

// ── openRange（A-B 区間リピートの「しおりとして保存」から開く。第15段） ──────

describe('useMomentEditor: openRange', () => {
  it('startMs=A・initialEndMs=B を入れ、editingBookmark を null（新規モード）にする', () => {
    const bookmark = makeBm(9, 0, 1000);
    const { result } = renderHook(() =>
      useMomentEditor(10, [bookmark], makeMediaRef(), 0, makeMa())
    );
    // 先に編集モードにしておき、openRange で新規モードへ切り替わることを確認する
    act(() => result.current.openEdit(bookmark));

    act(() => result.current.openRange(3000, 8000));

    expect(result.current.startMs).toBe(3000);
    expect(result.current.initialEndMs).toBe(8000);
    expect(result.current.editingBookmark).toBeNull();
    expect(result.current.infoOpen).toBe(true);
  });

  it('openInfo を呼ぶと initialEndMs が undefined に戻る（前回の区間が残らない）', () => {
    const { result } = renderHook(() => useMomentEditor(10, [], makeMediaRef(2.0), 0, makeMa()));
    act(() => result.current.openRange(3000, 8000));
    expect(result.current.initialEndMs).toBe(8000);

    act(() => result.current.openInfo());

    expect(result.current.initialEndMs).toBeUndefined();
  });

  it('openEdit を呼んでも initialEndMs が undefined に戻る（無関係な点しおりに前回の区間が紛れない）', () => {
    const bookmark = makeBm(4, 0, 1000, null);
    const { result } = renderHook(() =>
      useMomentEditor(10, [bookmark], makeMediaRef(), 0, makeMa())
    );
    act(() => result.current.openRange(3000, 8000));
    expect(result.current.initialEndMs).toBe(8000);

    act(() => result.current.openEdit(bookmark));

    expect(result.current.initialEndMs).toBeUndefined();
  });
});

// ── bookmarks ────────────────────────────────────────────────────────────────

describe('useMomentEditor: bookmarks', () => {
  it('fileIndex で絞り込まず全件返す（絞り込みは呼び出し側の責務）', () => {
    const initial = [makeBm(1, 0, 2000), makeBm(2, 1, 3000), makeBm(3, 2, 4000)];
    const { result } = renderHook(() => useMomentEditor(10, initial, makeMediaRef(), 1, makeMa()));

    const ids = result.current.bookmarks.map((b) => b.id);
    expect(ids).toEqual([1, 2, 3]);
  });
});

// ── 曲単体のしおり ───────────────────────────────────────────────────────────

function makeTrackBm(id: number, fileIndex: number): ContentDetailBookmark {
  return { ...makeBm(id, fileIndex, 0), kind: 'file' };
}

describe('useMomentEditor: toggleTrack', () => {
  it('その曲の曲単体が無ければ追加する', async () => {
    mockAddTrackBookmark.mockResolvedValue(makeTrackBm(30, 2));
    const { result } = renderHook(() => useMomentEditor(10, [], makeMediaRef(), 0, makeMa()));

    await act(() => result.current.toggleTrack(2));

    expect(mockAddTrackBookmark).toHaveBeenCalledWith(10, 2);
    expect(result.current.bookmarks.map((b) => b.id)).toEqual([30]);
  });

  it('1 件以上あれば全部削除し、file 注釈も消す（他の曲・位置しおりは残る）', async () => {
    mockDeleteBookmark.mockResolvedValue(undefined);
    const maSave = vi.fn().mockResolvedValue(undefined);
    const initial = [makeTrackBm(1, 2), makeTrackBm(2, 2), makeTrackBm(3, 3), makeBm(4, 2, 5000)];
    const { result } = renderHook(() =>
      useMomentEditor(10, initial, makeMediaRef(), 0, makeMa(maSave))
    );

    await act(() => result.current.toggleTrack(2));

    expect(mockDeleteBookmark).toHaveBeenCalledWith(10, 1);
    expect(mockDeleteBookmark).toHaveBeenCalledWith(10, 2);
    expect(mockDeleteBookmark).toHaveBeenCalledTimes(2);
    expect(maSave).toHaveBeenCalledWith(2, 'file', { score: null, tags: [] });
    expect(result.current.bookmarks.map((b) => b.id).sort()).toEqual([3, 4]);
    expect(mockAddTrackBookmark).not.toHaveBeenCalled();
  });

  it('処理中は再入せず、trackBusy が true になる', async () => {
    let resolve!: (b: ContentDetailBookmark) => void;
    mockAddTrackBookmark.mockReturnValue(new Promise((r) => (resolve = r)));
    const { result } = renderHook(() => useMomentEditor(10, [], makeMediaRef(), 0, makeMa()));

    let first!: Promise<void>;
    act(() => {
      first = result.current.toggleTrack(2);
      void result.current.toggleTrack(2);
    });
    expect(result.current.trackBusy).toBe(true);
    expect(mockAddTrackBookmark).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolve(makeTrackBm(30, 2));
      await first;
    });
    expect(result.current.trackBusy).toBe(false);
  });
});

describe('useMomentEditor: 曲単体の保存・削除', () => {
  it('編集モーダルからの保存は positionEnd を送らず、注釈は file キーへ', async () => {
    mockUpdateBookmark.mockResolvedValue(undefined);
    const maSave = vi.fn().mockResolvedValue(undefined);
    const bookmark = makeTrackBm(5, 2);
    const { result } = renderHook(() =>
      useMomentEditor(10, [bookmark], makeMediaRef(), 0, makeMa(maSave))
    );
    act(() => result.current.openEdit(bookmark));

    await act(() =>
      result.current.saveMoment(
        0,
        { isRange: false, startMs: 0, endMs: undefined, comment: 'メモ' },
        4,
        []
      )
    );

    expect(mockUpdateBookmark).toHaveBeenCalledWith(10, 5, 'メモ');
    expect(maSave).toHaveBeenCalledWith(2, 'file', { score: 4, tags: [] });
  });

  it('deleteMoment は曲単体なら file 注釈を消す', async () => {
    mockDeleteBookmark.mockResolvedValue(undefined);
    const maSave = vi.fn().mockResolvedValue(undefined);
    const bookmark = makeTrackBm(5, 2);
    const { result } = renderHook(() =>
      useMomentEditor(10, [bookmark], makeMediaRef(), 0, makeMa(maSave))
    );

    await act(() => result.current.deleteMoment(bookmark));

    expect(maSave).toHaveBeenCalledWith(2, 'file', { score: null, tags: [] });
  });
});

describe('useMomentEditor: mediaClock', () => {
  it('openInfo は clock の換算した原本の時刻を startMs にする', () => {
    const mediaRef = makeMediaRef(500);
    setMediaClock(mediaRef.current as HTMLMediaElement, { read: () => 12.3456, seek: vi.fn() });
    const { result } = renderHook(() => useMomentEditor(10, [], mediaRef, 0, makeMa()));
    act(() => result.current.openInfo());
    expect(result.current.startMs).toBe(12346);
  });
});
