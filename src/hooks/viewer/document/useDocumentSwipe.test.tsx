import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SNAP_DURATION_MS } from './swipeCommit';
import { useDocumentSwipe, type DocumentSwipeOptions } from './useDocumentSwipe';

/** 画面幅 400px → コミット閾値は 120px（30%） */
const EXTENT = 400;

/** コミット / 復帰アニメ中に data-track-inner へ書かれる transition 値 */
const ANIM_TRANSITION = `transform ${SNAP_DURATION_MS}ms ease-out`;

function makeEl(): HTMLElement {
  const el = document.createElement('div');
  document.body.appendChild(el);
  return el;
}

function down(el: HTMLElement, x: number, y = 300, pointerType = 'touch') {
  el.dispatchEvent(
    new PointerEvent('pointerdown', {
      bubbles: true,
      pointerId: 1,
      pointerType,
      clientX: x,
      clientY: y
    })
  );
}
function move(el: HTMLElement, x: number, y = 300) {
  el.dispatchEvent(
    new PointerEvent('pointermove', { bubbles: true, pointerId: 1, clientX: x, clientY: y })
  );
}
function up(el: HTMLElement, x: number, y = 300) {
  el.dispatchEvent(
    new PointerEvent('pointerup', { bubbles: true, pointerId: 1, clientX: x, clientY: y })
  );
}

function setup(overrides?: Partial<DocumentSwipeOptions>) {
  const el = makeEl();
  // DocumentPageTrack の data-track-inner に相当。ドラッグ量はこの要素の transform へ直接書かれる
  const inner = document.createElement('div');
  const next = vi.fn();
  const prev = vi.fn();
  const options: DocumentSwipeOptions = {
    el,
    enabled: true,
    writingMode: 'horizontal',
    extent: EXTENT,
    atNextEdge: false,
    atPrevEdge: false,
    canNext: true,
    canPrev: true,
    next,
    prev,
    ...overrides
  };
  const { result, rerender } = renderHook((o: DocumentSwipeOptions) => useDocumentSwipe(o), {
    initialProps: options
  });
  result.current.attachTrackInner(inner);
  return { el, inner, next, prev, result, rerender, options };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

describe('useDocumentSwipe', () => {
  it('左へ画面幅の30%以上スワイプすると次ページへ進む', () => {
    const { el, inner, next } = setup();
    act(() => {
      down(el, 300);
      move(el, 150);
      vi.advanceTimersByTime(200);
      up(el, 150);
    });
    // コミットアニメーションの完了を待ってからページが切り替わる
    act(() => vi.advanceTimersByTime(300));
    expect(next).toHaveBeenCalledTimes(1);
    expect(inner.style.transform).toBe('translateX(0px)');
  });

  it('末尾で次へスワイプすると onOverscrollNext を呼ぶ（次ページがあれば呼ばない）', () => {
    const onOverscrollNext = vi.fn();
    const { el, next } = setup({ canNext: false, atNextEdge: true, onOverscrollNext });
    act(() => {
      down(el, 300);
      move(el, 100);
      vi.advanceTimersByTime(200);
      up(el, 100);
    });
    expect(onOverscrollNext).toHaveBeenCalledTimes(1);
    expect(next).not.toHaveBeenCalled();
  });

  it('右へスワイプすると前ページへ戻る', () => {
    const { el, prev } = setup();
    act(() => {
      down(el, 100);
      move(el, 250);
      vi.advanceTimersByTime(200);
      up(el, 250);
    });
    act(() => vi.advanceTimersByTime(300));
    expect(prev).toHaveBeenCalledTimes(1);
  });

  // 縦書き(vertical-rl)は右→左に読み進む RTL のページ順。漫画 RTL ビューアーと同じく
  // 「右スワイプ = 次 / 左スワイプ = 前」（横書きとは逆）
  it('縦書きは「右スワイプ = 次ページ」（RTL のめくり方向に合わせる）', () => {
    const { el, next, prev } = setup({ writingMode: 'vertical' });
    act(() => {
      down(el, 100);
      move(el, 250);
      vi.advanceTimersByTime(200);
      up(el, 250);
    });
    act(() => vi.advanceTimersByTime(300));
    expect(next).toHaveBeenCalledTimes(1);
    expect(prev).not.toHaveBeenCalled();
  });

  it('縦書きは「左スワイプ = 前ページ」', () => {
    const { el, next, prev } = setup({ writingMode: 'vertical' });
    act(() => {
      down(el, 300);
      move(el, 150);
      vi.advanceTimersByTime(200);
      up(el, 150);
    });
    act(() => vi.advanceTimersByTime(300));
    expect(prev).toHaveBeenCalledTimes(1);
    expect(next).not.toHaveBeenCalled();
  });

  it('ドラッグ中は指に追従する（transition なしで transform を直接書く）', () => {
    const { el, inner } = setup();
    act(() => {
      down(el, 300);
      move(el, 240);
    });
    expect(inner.style.transform).toBe('translateX(-60px)');
    expect(inner.style.transition).toBe('none');
  });

  it('隣ページを描画できない方向（チャンク境界・文書の端）では追従を圧縮する', () => {
    const { el, inner } = setup({ atNextEdge: true });
    act(() => {
      down(el, 300);
      move(el, 200);
    });
    // -100 * 0.3
    expect(inner.style.transform).toBe('translateX(-30px)');
  });

  it('30%に届かなければ元に戻し、ページは送らない', () => {
    const { el, inner, next } = setup();
    act(() => {
      down(el, 300);
      move(el, 250);
      vi.advanceTimersByTime(500); // 遅いドラッグ（速度でもコミットしない）
      up(el, 250);
    });
    // 復帰アニメで 0 へ戻る
    expect(inner.style.transform).toBe('translateX(0px)');
    expect(inner.style.transition).toBe(ANIM_TRANSITION);
    act(() => vi.advanceTimersByTime(300));
    expect(next).not.toHaveBeenCalled();
    // アニメ完了後は transition を切り、次のドラッグが即時反映される
    expect(inner.style.transition).toBe('none');
  });

  it('速いフリックなら短い距離でもコミットする', () => {
    const { el, next } = setup();
    act(() => {
      down(el, 300);
      move(el, 240); // 60px
      vi.advanceTimersByTime(50); // 1.2px/ms
      up(el, 240);
    });
    act(() => vi.advanceTimersByTime(300));
    expect(next).toHaveBeenCalledTimes(1);
  });

  it('文書の末尾では次へ進まない', () => {
    const { el, next } = setup({ canNext: false });
    act(() => {
      down(el, 300);
      move(el, 100);
      vi.advanceTimersByTime(200);
      up(el, 100);
    });
    act(() => vi.advanceTimersByTime(300));
    expect(next).not.toHaveBeenCalled();
  });

  it('縦方向が支配的なドラッグ（スクロール意図）は無視する', () => {
    const { el, inner, next } = setup();
    act(() => {
      down(el, 300, 300);
      move(el, 260, 500);
    });
    expect(inner.style.transform).toBe('translateX(0px)');
    act(() => {
      vi.advanceTimersByTime(200);
      up(el, 260, 500);
    });
    expect(next).not.toHaveBeenCalled();
  });

  it('マウスは無視する（PC のドラッグは誤操作になるため）', () => {
    const { el, next } = setup();
    act(() => {
      down(el, 300, 300, 'mouse');
      move(el, 100);
      vi.advanceTimersByTime(200);
      up(el, 100);
    });
    act(() => vi.advanceTimersByTime(300));
    expect(next).not.toHaveBeenCalled();
  });

  it('テキスト選択中はスワイプを開始しない（範囲しおりと競合させない）', () => {
    const { el, next } = setup();
    vi.spyOn(window, 'getSelection').mockReturnValue({ isCollapsed: false } as Selection);
    act(() => {
      down(el, 300);
      move(el, 100);
      vi.advanceTimersByTime(200);
      up(el, 100);
    });
    act(() => vi.advanceTimersByTime(300));
    expect(next).not.toHaveBeenCalled();
  });

  it('enabled=false（スクロールモード / PC / モーダル中）では反応しない', () => {
    const { el, next } = setup({ enabled: false });
    act(() => {
      down(el, 300);
      move(el, 100);
      vi.advanceTimersByTime(200);
      up(el, 100);
    });
    act(() => vi.advanceTimersByTime(300));
    expect(next).not.toHaveBeenCalled();
  });

  // 回帰: 本文ロード中は要素が未マウント。初回 el=null のまま二度と購読されず、
  // スワイプが一度も効かなかった（RefObject を依存にしていたのが原因）。
  // トラック内側も未 attach のままで、transform 書き込みは no-op でも落ちない
  it('マウント時に要素がまだ無く、後から現れてもスワイプが購読される', () => {
    const el = makeEl();
    const next = vi.fn();
    const base: DocumentSwipeOptions = {
      el: null,
      enabled: true,
      writingMode: 'horizontal',
      extent: EXTENT,
      atNextEdge: false,
      atPrevEdge: false,
      canNext: true,
      canPrev: true,
      next,
      prev: vi.fn()
    };
    const { rerender } = renderHook((o: DocumentSwipeOptions) => useDocumentSwipe(o), {
      initialProps: base
    });
    rerender({ ...base, el });
    act(() => {
      down(el, 300);
      move(el, 150);
      vi.advanceTimersByTime(200);
      up(el, 150);
    });
    act(() => vi.advanceTimersByTime(300));
    expect(next).toHaveBeenCalledTimes(1);
  });

  // scroll↔paged 切替等の再マウントで、直接書いた古い transform が残った要素を渡されても
  // 必ず初期位置（translateX(0)・transition なし）から始まる
  it('attachTrackInner は attach 時に transform / transition を初期化する', () => {
    const { result } = setup();
    const stale = document.createElement('div');
    stale.style.transform = 'translateX(-120px)';
    stale.style.transition = ANIM_TRANSITION;
    result.current.attachTrackInner(stale);
    expect(stale.style.transform).toBe('translateX(0px)');
    expect(stale.style.transition).toBe('none');
  });

  // rerender-use-ref-transient-values: ドラッグ量は state に載せず DOM へ直接書くため、
  // 指追従（pointermove）でオーケストレータ以下の再レンダーが起きない
  it('ドラッグ追従（pointermove）では再レンダーが起きない', () => {
    const renderSpy = vi.fn();
    const el = makeEl();
    const options: DocumentSwipeOptions = {
      el,
      enabled: true,
      writingMode: 'horizontal',
      extent: EXTENT,
      atNextEdge: false,
      atPrevEdge: false,
      canNext: true,
      canPrev: true,
      next: vi.fn(),
      prev: vi.fn()
    };
    const { result } = renderHook(
      (o: DocumentSwipeOptions) => {
        renderSpy();
        return useDocumentSwipe(o);
      },
      { initialProps: options }
    );
    const inner = document.createElement('div');
    result.current.attachTrackInner(inner);
    const renders = renderSpy.mock.calls.length;
    act(() => {
      down(el, 300);
      move(el, 280);
      move(el, 260);
      move(el, 240);
    });
    expect(inner.style.transform).toBe('translateX(-60px)');
    expect(renderSpy.mock.calls.length).toBe(renders);
  });

  // PC のキー/タップ/ホイールからプログラム的にページ送りをアニメ化する入口
  describe('turn（プログラム的ページ送り）', () => {
    it('turn("next") はコミットアニメを起こし、完了後に next を呼び transform を 0 に戻す', () => {
      const { inner, next, result } = setup();
      act(() => result.current.turn('next'));
      // アニメ中は横書き next = 左へ画面幅ぶんスライド（-extent）
      expect(inner.style.transform).toBe(`translateX(-${EXTENT}px)`);
      expect(inner.style.transition).toBe(ANIM_TRANSITION);
      expect(next).not.toHaveBeenCalled();
      act(() => vi.advanceTimersByTime(300));
      expect(next).toHaveBeenCalledTimes(1);
      expect(inner.style.transform).toBe('translateX(0px)');
      expect(inner.style.transition).toBe('none');
    });

    it('turn("prev") は完了後に prev を呼ぶ', () => {
      const { prev, result } = setup();
      act(() => result.current.turn('prev'));
      act(() => vi.advanceTimersByTime(300));
      expect(prev).toHaveBeenCalledTimes(1);
    });

    it('アニメ中の再 turn は握り潰す（ホイール連打・キーリピートの多重送り防止）', () => {
      const { next, result } = setup();
      act(() => result.current.turn('next'));
      act(() => result.current.turn('next')); // timer 稼働中 → 無視
      act(() => vi.advanceTimersByTime(300));
      expect(next).toHaveBeenCalledTimes(1);
    });

    it('文書端（atNextEdge）では turn を即時実行しアニメしない', () => {
      const { inner, next, result } = setup({ atNextEdge: true });
      act(() => result.current.turn('next'));
      // 距離 0 = アニメ無しで即座に next、transform は据え置き 0
      expect(next).toHaveBeenCalledTimes(1);
      expect(inner.style.transform).toBe('translateX(0px)');
      expect(inner.style.transition).toBe('none');
    });

    it('enabled=false（PC）でも turn はページ送りする（enabled はドラッグ購読のみの門番）', () => {
      const { next, result } = setup({ enabled: false });
      act(() => result.current.turn('next'));
      act(() => vi.advanceTimersByTime(300));
      expect(next).toHaveBeenCalledTimes(1);
    });

    // 回帰: スマホの連打不具合。アニメ中にタップ（pointerdown）しても進行中コミットを殺さず、
    // 元ページへ戻らない。commit は完走して1ページだけ進む
    it('アニメ中のタップは進行中コミットを壊さない（元ページに戻らず1ページ進む）', () => {
      const { el, inner, next, result } = setup();
      act(() => result.current.turn('next')); // commit 開始（timer 250ms）
      // アニメ中にタップ（移動なし）
      act(() => {
        down(el, 200);
        up(el, 200);
      });
      act(() => vi.advanceTimersByTime(300));
      expect(next).toHaveBeenCalledTimes(1);
      expect(inner.style.transform).toBe('translateX(0px)');
    });

    it('アニメ中のタップは合成 click を握り潰す（tapNav の二重 turn を防ぐ）', () => {
      const { el, result } = setup();
      act(() => result.current.turn('next'));
      act(() => {
        down(el, 200);
        up(el, 200);
      });
      expect(result.current.consumeSuppressedClick()).toBe(true);
    });

    it('アニメ中に始めた実ドラッグは進行中コミットを引き取り二重送りしない', () => {
      const { el, inner, next, result } = setup();
      act(() => result.current.turn('next')); // commit1 開始
      // アニメ中に左へ実ドラッグ（閾値超え）→ commit1 を中断して指に引き取る
      act(() => {
        down(el, 300);
        move(el, 150);
      });
      // 引き取った瞬間に transition が切れ、指の位置へ即時追従する
      expect(inner.style.transition).toBe('none');
      expect(inner.style.transform).toBe('translateX(-150px)');
      act(() => {
        vi.advanceTimersByTime(200);
        up(el, 150);
      });
      act(() => vi.advanceTimersByTime(300));
      // commit1 は中断され、ドラッグの commit2 のみ発火（合計1回）
      expect(next).toHaveBeenCalledTimes(1);
    });
  });

  describe('スワイプ直後の合成 click 抑止', () => {
    it('スワイプ後は click を1回だけ握り潰す（二重ページ送りを防ぐ）', () => {
      const { el, result } = setup();
      act(() => {
        down(el, 300);
        move(el, 150);
        vi.advanceTimersByTime(200);
        up(el, 150);
      });
      expect(result.current.consumeSuppressedClick()).toBe(true);
      // 2回目は素通しする（次のタップを飲み込まない）
      expect(result.current.consumeSuppressedClick()).toBe(false);
    });

    it('タップ（ほぼ動かさない）なら click を通す（transform は 0 に戻す）', () => {
      const { el, inner, result } = setup();
      act(() => {
        down(el, 300);
        move(el, 297);
        up(el, 297);
      });
      expect(result.current.consumeSuppressedClick()).toBe(false);
      expect(inner.style.transform).toBe('translateX(0px)');
    });
  });
});
