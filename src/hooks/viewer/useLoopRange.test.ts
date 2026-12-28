import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import type { RefObject } from 'react';
import { useLoopRange, type UseLoopRangeArgs } from './useLoopRange';
import { resetMediaClockForTest, setMediaClock } from '../../utils/mediaClock';

type Args = UseLoopRangeArgs;

function makeMediaRef(): RefObject<HTMLMediaElement | null> {
  return { current: document.createElement('audio') };
}

/** 実コントローラの seek（currentTime を直接書き換える）を模したフェイク */
function makeSeek(mediaRef: RefObject<HTMLMediaElement | null>) {
  return vi.fn((t: number) => {
    if (mediaRef.current) mediaRef.current.currentTime = t;
  });
}

function baseArgs(overrides: Partial<Args> = {}): Args {
  const mediaRef = overrides.mediaRef ?? makeMediaRef();
  const seek = overrides.seek ?? makeSeek(mediaRef);
  const { mediaRef: _mediaRef, seek: _seek, ...rest } = overrides;
  return {
    mediaRef,
    seek,
    playing: false,
    duration: 100,
    step: 0.1,
    resetKey: 'c1:0',
    ...rest
  };
}

/** a=10, b=20 の looping 状態まで toggle 2 回で持っていく */
function setupLooping(overrides: Partial<Args> = {}) {
  const mediaRef = overrides.mediaRef ?? makeMediaRef();
  const seek = makeSeek(mediaRef);
  const { mediaRef: _mediaRef, seek: _seek, ...rest } = overrides;
  const args = baseArgs({ ...rest, mediaRef, seek });
  const el = mediaRef.current as HTMLMediaElement;
  const utils = renderHook((p: Args) => useLoopRange(p), { initialProps: args });
  act(() => {
    el.currentTime = 10;
    utils.result.current.toggle();
  });
  act(() => {
    el.currentTime = 20;
    utils.result.current.toggle();
  });
  // 区間が確定した時点で A へ戻す seek が 1 回走る（B を打った位置は区間の終端で、
  // そのままだと「越えた瞬間」が成立せずその周だけ末尾まで走ってしまうため）。
  // 以降のテストは「巻き戻しの seek」だけを数えたいので、ここでクリアする
  seek.mockClear();
  return { ...utils, el, seek, mediaRef, args };
}

describe('useLoopRange', () => {
  // jsdom の requestAnimationFrame は setTimeout ベースの実タイマーで、放置すると
  // テスト終了後に発火して act 警告になり得るため、sweepAutoScroll.test.ts と同様に
  // Map で手動管理できるフェイクへ差し替える（本テストではフレームを自動で進めない）
  let rafSpy: ReturnType<typeof vi.fn>;
  let cafSpy: ReturnType<typeof vi.fn>;
  let rafCallbacks: Map<number, FrameRequestCallback>;
  let nextRafId: number;

  beforeEach(() => {
    resetMediaClockForTest();
    rafCallbacks = new Map();
    nextRafId = 1;
    rafSpy = vi.fn((cb: FrameRequestCallback) => {
      const id = nextRafId++;
      rafCallbacks.set(id, cb);
      return id;
    });
    cafSpy = vi.fn((id: number) => {
      rafCallbacks.delete(id);
    });
    vi.stubGlobal('requestAnimationFrame', rafSpy);
    vi.stubGlobal('cancelAnimationFrame', cafSpy);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe('timeupdate による巻き戻し', () => {
    it('B を越えたら seek(A) が1回呼ばれ count が1になる', () => {
      const { result, el, seek } = setupLooping();

      act(() => {
        el.currentTime = 19.9;
        el.dispatchEvent(new Event('timeupdate'));
      });
      expect(seek).not.toHaveBeenCalled();

      act(() => {
        el.currentTime = 20.1;
        el.dispatchEvent(new Event('timeupdate'));
      });
      expect(seek).toHaveBeenCalledTimes(1);
      expect(seek).toHaveBeenCalledWith(10);
      expect(result.current.range).toEqual({ phase: 'looping', a: 10, b: 20, count: 1 });
    });

    it('越えた後に同じ位置で timeupdate が続いても2回目は呼ばれない', () => {
      const { result, el, seek } = setupLooping();

      act(() => {
        el.currentTime = 20.1;
        el.dispatchEvent(new Event('timeupdate'));
      });
      expect(seek).toHaveBeenCalledTimes(1);

      act(() => {
        // el.currentTime は seek フェイクにより a(10) へ書き戻され済み。そのまま継続サンプル
        el.dispatchEvent(new Event('timeupdate'));
      });
      expect(seek).toHaveBeenCalledTimes(1);
      expect(result.current.range.count).toBe(1);
    });

    it('B より後ろへ明示シーク（seeking→timeupdate）しても seek は呼ばれない（脱出できることの回帰）', () => {
      const { result, el, seek } = setupLooping();

      act(() => {
        // 実ブラウザでは currentTime の代入が同期反映されるため、先に位置を進めてから
        // 遅れて発火する seeking を模す（プロパティは既に新しい値を指している）
        el.currentTime = 25; // b(20) + 5
        el.dispatchEvent(new Event('seeking'));
      });
      act(() => {
        el.dispatchEvent(new Event('timeupdate'));
      });

      expect(seek).not.toHaveBeenCalled();
      expect(result.current.range.count).toBe(0);
    });
  });

  describe('resetKey', () => {
    it('resetKey が変わると range.phase が off に戻る', () => {
      const { result, rerender, args } = setupLooping({ resetKey: 'c1:0' });
      expect(result.current.range.phase).toBe('looping');

      act(() => {
        rerender({ ...args, resetKey: 'c2:0' });
      });

      expect(result.current.range).toEqual({ phase: 'off', a: null, b: null, count: 0 });
    });
  });

  describe('ended', () => {
    it('ループ中に ended が来たら seek(A) が呼ばれる', () => {
      const { el, seek } = setupLooping();

      act(() => {
        el.currentTime = 20;
        el.dispatchEvent(new Event('ended'));
      });

      expect(seek).toHaveBeenCalledWith(10);
    });

    it('looping でなければ ended で seek は呼ばれない', () => {
      const mediaRef = makeMediaRef();
      const el = mediaRef.current as HTMLMediaElement;
      const seek = makeSeek(mediaRef);
      renderHook((p: Args) => useLoopRange(p), {
        initialProps: baseArgs({ mediaRef, seek })
      });

      act(() => {
        el.dispatchEvent(new Event('ended'));
      });

      expect(seek).not.toHaveBeenCalled();
    });
  });

  describe('rAF の起動条件', () => {
    it('phase !== looping のときは rAF を張らない', () => {
      const mediaRef = makeMediaRef();
      renderHook((p: Args) => useLoopRange(p), {
        initialProps: baseArgs({ mediaRef, playing: true })
      });
      expect(rafSpy).not.toHaveBeenCalled();
    });

    it('playing:false のときは looping でも rAF を張らない', () => {
      setupLooping({ playing: false });
      expect(rafSpy).not.toHaveBeenCalled();
    });

    it('document.hidden のときは looping かつ playing でも rAF を張らない（timeupdate だけで動く）', () => {
      const original = Object.getOwnPropertyDescriptor(document, 'hidden');
      Object.defineProperty(document, 'hidden', { configurable: true, value: true });
      try {
        const { el, seek } = setupLooping({ playing: true });
        expect(rafSpy).not.toHaveBeenCalled();

        // 背面タブでも timeupdate 経由の巻き戻しは動く（音声を背面で聴く用途が生命線）
        act(() => {
          el.currentTime = 20.1;
          el.dispatchEvent(new Event('timeupdate'));
        });
        expect(seek).toHaveBeenCalledWith(10);
      } finally {
        if (original) Object.defineProperty(document, 'hidden', original);
        else delete (document as unknown as { hidden?: boolean }).hidden;
      }
    });

    it('looping かつ playing かつ前面のときは rAF を張る', () => {
      setupLooping({ playing: true });
      expect(rafSpy).toHaveBeenCalled();
    });
  });

  describe('toggle', () => {
    it('現在の再生位置で markLoopPoint を通す（off→armed→looping→off）', () => {
      const mediaRef = makeMediaRef();
      const el = mediaRef.current as HTMLMediaElement;
      const { result } = renderHook((p: Args) => useLoopRange(p), {
        initialProps: baseArgs({ mediaRef })
      });
      expect(result.current.range.phase).toBe('off');

      act(() => {
        el.currentTime = 5;
        result.current.toggle();
      });
      expect(result.current.range).toEqual({ phase: 'armed', a: 5, b: null, count: 0 });

      act(() => {
        el.currentTime = 15;
        result.current.toggle();
      });
      expect(result.current.range).toEqual({ phase: 'looping', a: 5, b: 15, count: 0 });

      act(() => {
        result.current.toggle();
      });
      expect(result.current.range).toEqual({ phase: 'off', a: null, b: null, count: 0 });
    });
  });

  describe('nudge', () => {
    it('step を使って端を動かし count を維持する', () => {
      const { result, el } = setupLooping({ step: 0.5 });

      act(() => {
        el.currentTime = 20.1;
        el.dispatchEvent(new Event('timeupdate'));
      });
      expect(result.current.range.count).toBe(1);

      act(() => {
        result.current.nudge('a', 1);
      });
      expect(result.current.range.a).toBe(10.5);
      expect(result.current.range.count).toBe(1);
    });
  });

  describe('アンマウント', () => {
    it('listener と rAF が解除される', () => {
      const mediaRef = makeMediaRef();
      const el = mediaRef.current as HTMLMediaElement;
      const removeSpy = vi.spyOn(el, 'removeEventListener');
      const { result, unmount } = renderHook((p: Args) => useLoopRange(p), {
        initialProps: baseArgs({ mediaRef, playing: true })
      });

      act(() => {
        el.currentTime = 10;
        result.current.toggle();
      });
      act(() => {
        el.currentTime = 20;
        result.current.toggle();
      });
      expect(rafSpy).toHaveBeenCalled();

      unmount();

      expect(removeSpy).toHaveBeenCalledWith('timeupdate', expect.any(Function));
      expect(removeSpy).toHaveBeenCalledWith('seeking', expect.any(Function));
      expect(removeSpy).toHaveBeenCalledWith('ended', expect.any(Function));
      expect(cafSpy).toHaveBeenCalled();
    });
  });

  // B を打った瞬間の再生位置は区間の終端そのもので、そのままだと「越えた瞬間」
  // （prev < b）が成立せず、その周だけ B を越えて末尾まで走ってしまう（実機で確認）
  describe('区間が確定したら A から再生し直す', () => {
    it('B を打って looping になると seek(A) が呼ばれる', () => {
      const mediaRef = makeMediaRef();
      const seek = makeSeek(mediaRef);
      const el = mediaRef.current as HTMLMediaElement;
      const { result } = renderHook((p: Args) => useLoopRange(p), {
        initialProps: baseArgs({ mediaRef, seek })
      });

      act(() => {
        el.currentTime = 10;
        result.current.toggle();
      });
      // A を打った時点（armed）ではまだ戻さない
      expect(seek).not.toHaveBeenCalled();

      act(() => {
        el.currentTime = 20;
        result.current.toggle();
      });
      expect(seek).toHaveBeenCalledWith(10);
      expect(result.current.range.phase).toBe('looping');
    });

    it('しおりから張ったときも A へ戻す（区間の外にいることがあるため）', () => {
      const mediaRef = makeMediaRef();
      const seek = makeSeek(mediaRef);
      const el = mediaRef.current as HTMLMediaElement;
      const { result } = renderHook((p: Args) => useLoopRange(p), {
        initialProps: baseArgs({ mediaRef, seek })
      });

      act(() => {
        el.currentTime = 55;
        result.current.startFromBookmark(10_000, 20_000);
      });
      expect(seek).toHaveBeenCalledWith(10);
      expect(result.current.range.phase).toBe('looping');
    });

    it('解除（looping → off）では seek しない', () => {
      const { result, seek } = setupLooping();
      act(() => result.current.toggle());
      expect(result.current.range.phase).toBe('off');
      expect(seek).not.toHaveBeenCalled();
    });
  });

  describe('mediaClock（MSE 継ぎ目なしループ中の原本の時刻）', () => {
    // 要素の currentTime は伸び続けるが、原本の時刻は 100 を引いた値、という clock
    const offsetClock = { read: (el: HTMLMediaElement) => el.currentTime - 100, seek: vi.fn() };

    it('toggle は clock の換算した時刻で A / B を打つ', () => {
      const mediaRef = makeMediaRef();
      const el = mediaRef.current as HTMLMediaElement;
      setMediaClock(el, offsetClock);
      const { result } = renderHook((p: Args) => useLoopRange(p), {
        initialProps: baseArgs({ mediaRef })
      });
      act(() => {
        el.currentTime = 105;
        result.current.toggle();
      });
      expect(result.current.range).toMatchObject({ phase: 'armed', a: 5 });
    });

    it('timeupdate の B 判定は clock の換算した時刻で行う', () => {
      const mediaRef = makeMediaRef();
      const el = mediaRef.current as HTMLMediaElement;
      setMediaClock(el, offsetClock);
      const seek = vi.fn();
      const { result } = renderHook((p: Args) => useLoopRange(p), {
        initialProps: baseArgs({ mediaRef, seek })
      });
      act(() => {
        el.currentTime = 110;
        result.current.toggle();
      });
      act(() => {
        el.currentTime = 120;
        result.current.toggle();
      });
      seek.mockClear();
      // 要素の時刻は 120 を越えているが、原本の時刻は 19.9 なので B 未満
      act(() => {
        el.currentTime = 119.9;
        el.dispatchEvent(new Event('timeupdate'));
      });
      expect(seek).not.toHaveBeenCalled();
      act(() => {
        el.currentTime = 120.1;
        el.dispatchEvent(new Event('timeupdate'));
      });
      expect(seek).toHaveBeenCalledWith(10);
    });
  });

  describe('suspendRewind / noteWrap（MSE の継ぎ目なしループ中）', () => {
    // MSE 中は区間の終端がサーバーのコマ合わせで B より 1 コマ先になり得るので、換算した
    // 時刻が B を越えても巻き戻さない（巻き戻すと周回の頭へ飛んで継ぎ目が出る）
    it('suspendRewind の間は B を越えても seek せず count も増えない', () => {
      const { result, el, seek, rerender, args } = setupLooping();
      rerender({ ...args, suspendRewind: true });

      act(() => {
        el.currentTime = 19.9;
        el.dispatchEvent(new Event('timeupdate'));
      });
      act(() => {
        el.currentTime = 20.01;
        el.dispatchEvent(new Event('timeupdate'));
      });

      expect(seek).not.toHaveBeenCalled();
      expect(result.current.range.count).toBe(0);
    });

    it('suspendRewind の間は ended でも巻き戻さない', () => {
      const { el, seek, rerender, args } = setupLooping();
      rerender({ ...args, suspendRewind: true });

      act(() => {
        el.dispatchEvent(new Event('ended'));
      });

      expect(seek).not.toHaveBeenCalled();
    });

    it('noteWrap は looping の間だけ count を 1 増やす', () => {
      const { result } = setupLooping();

      act(() => result.current.noteWrap());
      expect(result.current.range.count).toBe(1);

      act(() => result.current.clear());
      act(() => result.current.noteWrap());
      expect(result.current.range).toEqual({ phase: 'off', a: null, b: null, count: 0 });
    });
  });
});
