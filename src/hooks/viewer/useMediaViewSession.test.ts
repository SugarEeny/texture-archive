// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import type { RefObject } from 'react';

const handle = vi.hoisted(() => ({
  commitUnits: vi.fn(),
  addContentMs: vi.fn(),
  setPos: vi.fn()
}));
// 引数の型を unknown で受けておく（渡された値を検証するため mock.calls から読み出す）
const useViewSessionMock = vi.hoisted(() => vi.fn((_params: unknown) => handle));
vi.mock('./useViewSession', () => ({ useViewSession: useViewSessionMock }));

import { useMediaViewSession } from './useMediaViewSession';
import { resetMediaClockForTest, setMediaClock } from '../../utils/mediaClock';

interface Props {
  contentId: number;
  fileIndex: number;
}

function setup(initialProps: Props = { contentId: 7, fileIndex: 0 }) {
  const el = document.createElement('video');
  const mediaRef: RefObject<HTMLMediaElement | null> = { current: el };
  const view = renderHook(
    (p: Props) => useMediaViewSession({ mediaRef, contentId: p.contentId, fileIndex: p.fileIndex }),
    { initialProps }
  );
  return { el, view };
}

/** 再生位置を秒で進めて timeupdate を発火する（実ブラウザの毎 250ms 相当） */
function timeupdateAt(el: HTMLMediaElement, seconds: number) {
  act(() => {
    el.currentTime = seconds;
    el.dispatchEvent(new Event('timeupdate'));
  });
}

function fire(el: HTMLMediaElement, type: string) {
  act(() => {
    el.dispatchEvent(new Event(type));
  });
}

interface SessionParams {
  contentId: number;
  fileIndex: number;
  unitKind: string;
  isPlaying?: boolean;
}

/** useViewSession に最後に渡された引数 */
function lastParams(): SessionParams {
  return useViewSessionMock.mock.calls.at(-1)?.[0] as SessionParams;
}

function totalContentMs() {
  return handle.addContentMs.mock.calls.reduce((sum, [ms]) => sum + (ms as number), 0);
}

beforeEach(() => {
  resetMediaClockForTest();
  handle.commitUnits.mockReset();
  handle.addContentMs.mockReset();
  handle.setPos.mockReset();
  useViewSessionMock.mockClear();
});

describe('useMediaViewSession', () => {
  it('ミリ秒単位のセッションとして開始する', () => {
    setup({ contentId: 7, fileIndex: 2 });

    expect(lastParams()).toMatchObject({ contentId: 7, fileIndex: 2, unitKind: 'ms' });
  });

  it('再生状態を一次情報源にする（play で計測開始、pause/ended で停止）', () => {
    // 停止したまま置かれている動画を「見ている」ことにしない
    const { el } = setup();
    expect(lastParams().isPlaying).toBe(false);

    fire(el, 'play');
    expect(lastParams().isPlaying).toBe(true);

    fire(el, 'pause');
    expect(lastParams().isPlaying).toBe(false);

    fire(el, 'play');
    fire(el, 'ended');
    expect(lastParams().isPlaying).toBe(false);
  });

  it('タブが隠れていても再生中は計測を続ける（PiP・音声のバックグラウンド再生）', () => {
    // PiP はビューアー外で再生を続ける唯一の設計上の経路で、別タブ作業中は必ず hidden になる。
    // hidden で止めると動画の主要な視聴形態が丸ごと 0 になる
    const { el } = setup();
    fire(el, 'play');
    act(() => {
      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });

    timeupdateAt(el, 1);

    expect(lastParams().isPlaying).toBe(true);
    expect(totalContentMs()).toBe(1000);
  });

  it('再生位置の進みを作品尺として積む', () => {
    const { el } = setup();
    fire(el, 'play');

    timeupdateAt(el, 0.5);
    timeupdateAt(el, 1);

    expect(handle.addContentMs).toHaveBeenNthCalledWith(1, 500);
    expect(handle.addContentMs).toHaveBeenNthCalledWith(2, 500);
  });

  it('整数ミリ秒で積む（サーバの受け口が整数しか受け付けない）', () => {
    const { el } = setup();

    timeupdateAt(el, 0.4567);

    expect(handle.addContentMs).toHaveBeenCalledWith(457);
  });

  it('巻き戻しは積まない', () => {
    const { el } = setup();
    timeupdateAt(el, 5);
    handle.addContentMs.mockClear();

    timeupdateAt(el, 2);

    expect(handle.addContentMs).not.toHaveBeenCalled();
  });

  it('画質切替で currentTime が 0 に落ちて元の位置へ戻っても積まない', () => {
    // 画質切替は removeAttribute('src') + load() で currentTime が一旦 0 に落ちてから
    // seek し直すため、大きな負→正の往復になる（useVideoProgress の lastPosRef と同じ防御）
    const { el } = setup();
    timeupdateAt(el, 300);
    handle.addContentMs.mockClear();

    timeupdateAt(el, 0); // src 差替で 0 に落ちる
    act(() => {
      el.currentTime = 300; // 復帰シーク
      el.dispatchEvent(new Event('seeked'));
    });
    timeupdateAt(el, 300.5);

    // 復帰ぶんの 300 秒を視聴として数えず、シーク後の実再生ぶんだけ積む
    expect(totalContentMs()).toBe(500);
  });

  it('想定間隔を超える跳びは積まない（シークバー操作）', () => {
    const { el } = setup();
    timeupdateAt(el, 10);
    handle.addContentMs.mockClear();

    timeupdateAt(el, 600);

    expect(handle.addContentMs).not.toHaveBeenCalled();
  });

  it('シーク直後は新しい位置を基準に数え直す', () => {
    const { el } = setup();
    act(() => {
      el.currentTime = 120;
      el.dispatchEvent(new Event('seeked'));
    });

    timeupdateAt(el, 120.5);

    expect(totalContentMs()).toBe(500);
  });

  it('最終位置をセッションへ伝える', () => {
    const { el } = setup();

    timeupdateAt(el, 12.34);

    expect(handle.setPos).toHaveBeenLastCalledWith(12340);
  });

  it('再生が進んでもセッションを分裂させない（渡す識別子が変わらない）', () => {
    // PersistentVideoProvider の changeQuality は setSession で参照ごと差し替えるため、
    // session 由来の値を渡すと画質切替のたびにセッションが分裂して1本の視聴が複数行になる
    const { el } = setup();
    fire(el, 'play');
    timeupdateAt(el, 1);
    timeupdateAt(el, 2);

    const keys = useViewSessionMock.mock.calls.map((c) => {
      const p = c[0] as Record<string, unknown>;
      return JSON.stringify({ ...p, isPlaying: undefined });
    });
    expect(new Set(keys).size).toBe(1);
  });

  it('トラックが変われば別セッションになる（アルバムの曲送り）', () => {
    const { el, view } = setup({ contentId: 7, fileIndex: 0 });
    timeupdateAt(el, 200);
    handle.addContentMs.mockClear();

    act(() => {
      el.currentTime = 0; // 新しいトラックのロード
    });
    view.rerender({ contentId: 7, fileIndex: 1 });
    timeupdateAt(el, 0.5);

    expect(lastParams()).toMatchObject({ contentId: 7, fileIndex: 1 });
    // 前トラックの位置を引きずらず、新トラックの先頭から数える
    expect(totalContentMs()).toBe(500);
  });

  it('セッション無しの番兵（contentId=0）では計測しない', () => {
    const { el } = setup({ contentId: 0, fileIndex: 0 });

    fire(el, 'play');
    timeupdateAt(el, 1);

    expect(handle.addContentMs).not.toHaveBeenCalled();
    expect(handle.setPos).not.toHaveBeenCalled();
  });
});

describe('mediaClock（MSE 継ぎ目なしループ）', () => {
  it('要素の時刻が周回で伸び続けても、clock の換算した原本の時刻で位置と視聴量を数える', () => {
    const { el } = setup();
    // 周期 10 秒: 要素の時刻 → 原本の時刻は 10 で割った余り
    setMediaClock(el, { read: (e) => e.currentTime % 10, seek: vi.fn() });

    timeupdateAt(el, 9.8);
    handle.addContentMs.mockClear();
    handle.setPos.mockClear();
    // 要素は 10.1（原本は 0.1）へ。素の currentTime なら +300ms が積まれてしまう
    timeupdateAt(el, 10.1);

    expect(handle.setPos).toHaveBeenCalledWith(100);
    expect(handle.addContentMs).not.toHaveBeenCalled();
  });
});
