// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useVideoProgress } from './useVideoProgress';
import { api } from '../../services/api';
import { invalidateCache } from '../useContentsCache';
import { resetMediaClockForTest, setMediaClock } from '../../utils/mediaClock';

vi.mock('../../services/api', () => ({
  api: {
    getVideoProgress: vi.fn(),
    putVideoProgress: vi.fn()
  }
}));

vi.mock('../useContentsCache', () => ({
  invalidateCache: vi.fn()
}));

const mockSuppressed = vi.hoisted(() => vi.fn(() => false));
vi.mock('../../utils/bookmarkListProgressSuppression', () => ({
  isProgressWriteSuppressed: mockSuppressed
}));

const mockGet = vi.mocked(api.getVideoProgress);
const mockPut = vi.mocked(api.putVideoProgress);
const mockInvalidate = vi.mocked(invalidateCache);

function makeVideoRef(readyState = 1) {
  const el = {
    currentTime: 0,
    readyState,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn()
  };
  return { current: el as unknown as HTMLVideoElement };
}

// video 要素に vi.fn() で登録されたハンドラを発火するヘルパー。
// removeEventListener 済みのハンドラは実 DOM と同様に発火対象から除外する
function fireVideoEvent(ref: ReturnType<typeof makeVideoRef>, type: string) {
  const addMock = ref.current.addEventListener as unknown as ReturnType<typeof vi.fn>;
  const removeMock = ref.current.removeEventListener as unknown as ReturnType<typeof vi.fn>;
  const removed = new Set(
    removeMock.mock.calls.filter(([t]: unknown[]) => t === type).map(([, h]: unknown[]) => h)
  );
  addMock.mock.calls
    .filter(([t, h]: unknown[]) => t === type && !removed.has(h))
    .forEach(([, h]: unknown[]) => (h as () => void)());
}

describe('useVideoProgress', () => {
  beforeEach(() => {
    resetMediaClockForTest();
    vi.clearAllMocks();
    mockSuppressed.mockReturnValue(false); // CRITICAL: テスト間で呼び出し履歴をリセット
    mockGet.mockResolvedValue({ position: 5000, isFinished: false });
    mockPut.mockResolvedValue(undefined as never);
  });

  afterEach(() => {
    // jsdom の visibilityState を 'visible' に戻してテスト間の汚染を防ぐ
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
  });

  it('skipResume=false (default): 保存位置(5000ms)を秒に変換してシークする', async () => {
    const ref = makeVideoRef(1);
    renderHook(() => useVideoProgress(ref, 1));
    await act(async () => {});
    expect(ref.current.currentTime).toBe(5);
  });

  it('skipResume=true: 保存位置があってもシークしない', async () => {
    const ref = makeVideoRef(1);
    renderHook(() => useVideoProgress(ref, 1, true));
    await act(async () => {});
    expect(ref.current.currentTime).toBe(0);
    // getVideoProgress は呼ばれない（スキップ）
    expect(mockGet).not.toHaveBeenCalled();
  });

  it('position=0 のとき skipResume=false でもシークしない', async () => {
    mockGet.mockResolvedValue({ position: 0, isFinished: false });
    const ref = makeVideoRef(1);
    renderHook(() => useVideoProgress(ref, 1));
    await act(async () => {});
    expect(ref.current.currentTime).toBe(0);
  });

  it('readyState < 1 のとき loadedmetadata イベントリスナーを登録する', async () => {
    const ref = makeVideoRef(0); // readyState < 1
    renderHook(() => useVideoProgress(ref, 1));
    await act(async () => {});
    expect(ref.current.addEventListener).toHaveBeenCalledWith(
      'loadedmetadata',
      expect.any(Function)
    );
  });

  // --- 進捗保存の確実性テスト（新規）---

  it('teardown 時 currentTime=0 でも直近 timeupdate 位置(42000ms)を保存する（0 上書き防止）', async () => {
    const ref = makeVideoRef(1);
    ref.current.currentTime = 42; // 42 秒付近で視聴中
    const { unmount } = renderHook(() => useVideoProgress(ref, 1, true));
    await act(async () => {});
    // timeupdate を発火して lastPosRef を更新
    await act(async () => {
      fireVideoEvent(ref, 'timeupdate');
    });
    // useVideoPlayback の src 切離しで currentTime が 0 にリセットされる状況を再現
    ref.current.currentTime = 0;
    unmount();
    // 0 ではなく 42000ms で保存されていること
    expect(mockPut).toHaveBeenLastCalledWith(1, 42000, { fileIndex: 0, keepalive: false });
  });

  it('直近位置なし かつ currentTime=0 で unmount → putVideoProgress は呼ばれない（0 上書き防止）', async () => {
    const ref = makeVideoRef(1);
    // currentTime=0 のまま timeupdate も発火しない
    const { unmount } = renderHook(() => useVideoProgress(ref, 1, true));
    await act(async () => {});
    unmount();
    // pos=0 は保存しない（既存進捗を消さない）
    expect(mockPut).not.toHaveBeenCalled();
  });

  it('visibilitychange(hidden) で keepalive:true 付き保存', async () => {
    const ref = makeVideoRef(1);
    ref.current.currentTime = 30;
    renderHook(() => useVideoProgress(ref, 1, true));
    await act(async () => {});
    await act(async () => {
      fireVideoEvent(ref, 'timeupdate');
    });
    await act(async () => {
      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(mockPut).toHaveBeenLastCalledWith(1, 30000, { fileIndex: 0, keepalive: true });
  });

  it('pagehide で keepalive:true 付き保存', async () => {
    const ref = makeVideoRef(1);
    ref.current.currentTime = 15;
    renderHook(() => useVideoProgress(ref, 1, true));
    await act(async () => {});
    await act(async () => {
      fireVideoEvent(ref, 'timeupdate');
    });
    await act(async () => {
      window.dispatchEvent(new Event('pagehide'));
    });
    expect(mockPut).toHaveBeenLastCalledWith(1, 15000, { fileIndex: 0, keepalive: true });
  });

  // --- startAtMs（明示開始位置）テスト ---

  it('startAtMs=30000 → currentTime=30 にシーク（サーバ進捗を取得しない）', async () => {
    const ref = makeVideoRef(1);
    renderHook(() => useVideoProgress(ref, 1, false, 30000));
    await act(async () => {});
    expect(ref.current.currentTime).toBe(30);
    expect(mockGet).not.toHaveBeenCalled();
  });

  it('startAtMs=0 → 先頭位置のままサーバ進捗を取得しない（先頭再生）', async () => {
    const ref = makeVideoRef(1);
    renderHook(() => useVideoProgress(ref, 1, false, 0));
    await act(async () => {});
    expect(ref.current.currentTime).toBe(0);
    expect(mockGet).not.toHaveBeenCalled();
  });

  it('再生中の同一トラックに startAtMs=0 が指定されたら頭出しシークする（長押しで最初から再生）', async () => {
    const ref = makeVideoRef(1);
    // 同一トラックを 37 秒地点まで再生中
    ref.current.currentTime = 37;
    const { rerender } = renderHook(
      ({ startAtMs }: { startAtMs?: number }) => useVideoProgress(ref, 1, true, startAtMs),
      { initialProps: { startAtMs: undefined as number | undefined } }
    );
    await act(async () => {});
    expect(ref.current.currentTime).toBe(37);

    // 長押しシークで先頭（t=0）を明示指定
    rerender({ startAtMs: 0 });
    await act(async () => {});
    expect(ref.current.currentTime).toBe(0);
  });

  it('startAtMs 未指定(undefined) → 既存のサーバ再開挙動（getVideoProgress を呼ぶ）', async () => {
    const ref = makeVideoRef(1);
    renderHook(() => useVideoProgress(ref, 1, false, undefined));
    await act(async () => {});
    expect(mockGet).toHaveBeenCalledWith(1, 0);
    expect(ref.current.currentTime).toBe(5); // position=5000ms → 5s
  });

  // --- fileIndex（複数ファイル動画） テスト ---

  it('fileIndex=1 → getVideoProgress(id, 1) を呼ぶ', async () => {
    const ref = makeVideoRef(1);
    renderHook(() => useVideoProgress(ref, 1, false, undefined, 1));
    await act(async () => {});
    expect(mockGet).toHaveBeenCalledWith(1, 1);
  });

  it('fileIndex=1 + timeupdate → putVideoProgress の fileIndex に 1 が渡される', async () => {
    const ref = makeVideoRef(1);
    ref.current.currentTime = 20;
    renderHook(() => useVideoProgress(ref, 1, true, undefined, 1));
    await act(async () => {});
    await act(async () => {
      fireVideoEvent(ref, 'timeupdate');
    });
    const { unmount } = renderHook(() => useVideoProgress(ref, 1, true, undefined, 1));
    unmount();
    expect(mockPut).toHaveBeenCalledWith(
      1,
      expect.any(Number),
      expect.objectContaining({ fileIndex: 1 })
    );
  });

  it('fileIndex 省略(=0) は既存テストと同様に動作する（無回帰）', async () => {
    const ref = makeVideoRef(1);
    renderHook(() => useVideoProgress(ref, 1));
    await act(async () => {});
    expect(mockGet).toHaveBeenCalledWith(1, 0);
    expect(ref.current.currentTime).toBe(5);
  });

  // --- invalidateCache（一覧反映）テスト ---

  it('保存成功後に invalidateCache が呼ばれる（一覧への即時反映）', async () => {
    const ref = makeVideoRef(1);
    ref.current.currentTime = 20;
    // putVideoProgress が解決したとき invalidateCache が呼ばれることを確認
    let resolvePut!: () => void;
    mockPut.mockReturnValue(
      new Promise<never>((resolve) => {
        resolvePut = resolve as () => void;
      })
    );
    renderHook(() => useVideoProgress(ref, 1, true));
    await act(async () => {});
    await act(async () => {
      fireVideoEvent(ref, 'timeupdate');
    });
    // 保存前は呼ばれていない
    expect(mockInvalidate).not.toHaveBeenCalled();
    // putVideoProgress を解決させる
    await act(async () => {
      resolvePut();
    });
    expect(mockInvalidate).toHaveBeenCalledTimes(1);
  });

  it('pos=0 で保存しないとき invalidateCache も呼ばれない', async () => {
    const ref = makeVideoRef(1);
    // currentTime=0 のまま timeupdate も発火しない → pos=0 → 保存スキップ
    const { unmount } = renderHook(() => useVideoProgress(ref, 1, true));
    await act(async () => {});
    unmount();
    expect(mockPut).not.toHaveBeenCalled();
    expect(mockInvalidate).not.toHaveBeenCalled();
  });

  // --- contentId=0（セッションなし番兵）テスト ---

  it('contentId=0（セッションなし）では getVideoProgress を呼ばない', async () => {
    const ref = makeVideoRef(1);
    renderHook(() => useVideoProgress(ref, 0));
    await act(async () => {});
    expect(mockGet).not.toHaveBeenCalled();
  });

  it('contentId=0（セッションなし）では unmount しても putVideoProgress を呼ばない', async () => {
    const ref = makeVideoRef(1);
    ref.current.currentTime = 30;
    const { unmount } = renderHook(() => useVideoProgress(ref, 0));
    await act(async () => {});
    unmount();
    expect(mockPut).not.toHaveBeenCalled();
  });

  it('セッション終了（contentId 実値→0）で直前の再生位置が1回だけ保存される', async () => {
    const ref = makeVideoRef(1);
    ref.current.currentTime = 50;
    const { rerender } = renderHook(({ contentId }) => useVideoProgress(ref, contentId, true), {
      initialProps: { contentId: 1 }
    });
    await act(async () => {});
    await act(async () => {
      fireVideoEvent(ref, 'timeupdate');
    });
    const callsBeforeClose = mockPut.mock.calls.length;
    rerender({ contentId: 0 });
    // セッション終了のクリーンアップで1回だけ追加保存される（直近位置 50000ms）
    expect(mockPut.mock.calls.length).toBe(callsBeforeClose + 1);
    expect(mockPut).toHaveBeenLastCalledWith(1, 50000, { fileIndex: 0, keepalive: false });
  });

  it('別コンテンツへ切り替えた新セッションでも resume シークが再度働く（resumedRef の永続化バグ回帰防止）', async () => {
    // useVideoProgress は PersistentVideoContext 内で一度だけ呼ばれ、複数セッションを
    // またいで同じフックインスタンス（同じ useRef）を使い回す。resumedRef が最初の
    // セッションのまま true に固定されると、2本目以降の動画は二度と resume しなくなる。
    mockGet.mockResolvedValueOnce({ position: 5000, isFinished: false });
    const ref = makeVideoRef(1);
    const { rerender } = renderHook(({ contentId }) => useVideoProgress(ref, contentId), {
      initialProps: { contentId: 1 }
    });
    await act(async () => {});
    expect(ref.current.currentTime).toBe(5);

    mockGet.mockResolvedValueOnce({ position: 8000, isFinished: false });
    rerender({ contentId: 2 });
    await act(async () => {});
    act(() => fireVideoEvent(ref, 'loadedmetadata'));
    expect(ref.current.currentTime).toBe(8);
  });

  // --- トラック切替時の readyState 巻き戻り回帰防止 ---

  it('別コンテンツへの切替直後は旧トラックの readyState(>=1) を信用せず即座にシークしない', async () => {
    mockGet.mockResolvedValueOnce({ position: 5000, isFinished: false });
    const ref = makeVideoRef(1);
    const { rerender } = renderHook(({ contentId }) => useVideoProgress(ref, contentId), {
      initialProps: { contentId: 1 }
    });
    await act(async () => {});
    expect(ref.current.currentTime).toBe(5);

    mockGet.mockResolvedValueOnce({ position: 8000, isFinished: false });
    rerender({ contentId: 2 });
    await act(async () => {});
    // loadedmetadata 未発火の間は旧位置のまま（先頭巻き戻りバグの回帰防止）
    expect(ref.current.currentTime).toBe(5);

    act(() => fireVideoEvent(ref, 'loadedmetadata'));
    expect(ref.current.currentTime).toBe(8);
  });

  it('同一 contentId でも fileIndex が変われば別トラック扱いとなり loadedmetadata を待つ', async () => {
    mockGet.mockResolvedValueOnce({ position: 5000, isFinished: false });
    const ref = makeVideoRef(1);
    const { rerender } = renderHook(
      ({ fileIndex }) => useVideoProgress(ref, 1, false, undefined, fileIndex),
      { initialProps: { fileIndex: 0 } }
    );
    await act(async () => {});
    expect(ref.current.currentTime).toBe(5);

    mockGet.mockResolvedValueOnce({ position: 12000, isFinished: false });
    rerender({ fileIndex: 1 });
    await act(async () => {});
    expect(ref.current.currentTime).toBe(5);

    act(() => fireVideoEvent(ref, 'loadedmetadata'));
    expect(ref.current.currentTime).toBe(12);
  });

  it('同一トラックのままの startAtMs 変更（再シーク）は readyState を信用し即座に反映する', async () => {
    const ref = makeVideoRef(1);
    const { rerender } = renderHook(
      ({ startAtMs }) => useVideoProgress(ref, 1, false, startAtMs, 0),
      { initialProps: { startAtMs: 30000 } }
    );
    await act(async () => {});
    expect(ref.current.currentTime).toBe(30);

    rerender({ startAtMs: 45000 });
    await act(async () => {});
    // loadedmetadata を待たず即時反映（同一トラック内の長押しシーク相当）
    expect(ref.current.currentTime).toBe(45);
  });

  it('連続トラック切替中に発火しない pending シークは cleanup で除去される', async () => {
    const ref = makeVideoRef(1);
    const { rerender } = renderHook(
      ({ contentId, startAtMs }) => useVideoProgress(ref, contentId, false, startAtMs),
      { initialProps: { contentId: 1, startAtMs: 10000 } }
    );
    await act(async () => {});
    expect(ref.current.currentTime).toBe(10); // 初回のみ即時反映

    rerender({ contentId: 2, startAtMs: 20000 });
    await act(async () => {});
    rerender({ contentId: 3, startAtMs: 30000 });
    await act(async () => {});
    expect(ref.current.currentTime).toBe(10); // まだ未反映

    act(() => fireVideoEvent(ref, 'loadedmetadata'));
    // B(20) 用の pending リスナーが cleanup で除去されていれば C(30) のみ反映される
    expect(ref.current.currentTime).toBe(30);
    expect(ref.current.removeEventListener).toHaveBeenCalledWith(
      'loadedmetadata',
      expect.any(Function)
    );
  });

  describe('mediaClock（MSE 継ぎ目なしループ中の原本の時刻）', () => {
    it('開始位置のシークは clock 経由で書き、要素の currentTime には直接書かない', async () => {
      const ref = makeVideoRef(1);
      const seek = vi.fn();
      setMediaClock(ref.current, { read: () => 0, seek });
      renderHook(() => useVideoProgress(ref, 1, true, 30000));
      await act(async () => {});
      expect(seek).toHaveBeenCalledWith(ref.current, 30);
      expect(ref.current.currentTime).toBe(0);
    });

    it('保存する位置は clock の原本の時刻（要素の currentTime ではない）', async () => {
      const ref = makeVideoRef(1);
      ref.current.currentTime = 500;
      setMediaClock(ref.current, { read: () => 12.5, seek: vi.fn() });
      renderHook(() => useVideoProgress(ref, 1, true));
      await act(async () => {});
      fireVideoEvent(ref, 'pause');
      expect(mockPut).toHaveBeenCalledWith(1, 12500, expect.anything());
    });
  });

  it('連続再生で位置を残さない設定のときは、離脱時の保存もしない', async () => {
    mockSuppressed.mockReturnValue(true);
    const ref = makeVideoRef(1);
    ref.current.currentTime = 42;
    const { unmount } = renderHook(() => useVideoProgress(ref, 1, true));
    await act(async () => {});
    unmount();
    expect(mockPut).not.toHaveBeenCalled();
  });
});
