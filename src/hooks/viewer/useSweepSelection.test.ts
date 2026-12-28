import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useSweepSelection } from './useSweepSelection';

/**
 * x 座標をページ番号に写す偽ヒットテスト（10px ごとに 1 ページ）。
 * jsdom には document.elementFromPoint が無いため差し込む。
 */
function stubElementFromPoint(buttons: HTMLElement[]) {
  Object.defineProperty(document, 'elementFromPoint', {
    configurable: true,
    writable: true,
    value: (x: number) => buttons[Math.floor(x / 10)] ?? null
  });
}

// 自動スクロールの rAF ループをテストから 1 フレームずつ進められるよう差し替える
// （src/hooks/usePeopleListScrollState.test.ts と同形）。既存（スクローラ無し）テストは
// autoScroll が requestAnimationFrame を呼ばないため影響を受けない。
let rafCallbacks = new Map<number, FrameRequestCallback>();
let nextRafId = 1;
function flushFrame(ts: number) {
  const pending = [...rafCallbacks.values()];
  rafCallbacks.clear();
  for (const cb of pending) cb(ts);
}

beforeEach(() => {
  rafCallbacks = new Map();
  nextRafId = 1;
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    const id = nextRafId++;
    rafCallbacks.set(id, cb);
    return id;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    rafCallbacks.delete(id);
  });
});

afterEach(() => {
  Reflect.deleteProperty(document, 'elementFromPoint');
  vi.unstubAllGlobals();
});

/** container と、10px 刻みに並んだ data-page 付き button 群を作る */
function makeContainer(pageCount: number) {
  const container = document.createElement('div');
  container.setPointerCapture = vi.fn();
  container.releasePointerCapture = vi.fn();
  document.body.appendChild(container);

  const buttons: HTMLElement[] = [];
  for (let i = 0; i < pageCount; i += 1) {
    const button = document.createElement('button');
    button.setAttribute('data-page', String(i + 1));
    container.appendChild(button);
    buttons.push(button);
  }
  stubElementFromPoint(buttons);
  return { container, buttons };
}

/** container に固定矩形 + clamp 付き scrollTop を持つ Virtuoso スクローラを追加する */
function appendScroller(
  container: HTMLElement,
  over: { top: number; bottom: number }
): HTMLElement {
  const { top, bottom } = over;
  const scroller = document.createElement('div');
  scroller.setAttribute('data-virtuoso-scroller', '');
  const rect = {
    top,
    bottom,
    height: bottom - top,
    left: 0,
    right: 300,
    width: 300,
    x: 0,
    y: top,
    toJSON: () => ({})
  } as DOMRect;
  Object.defineProperty(scroller, 'getBoundingClientRect', {
    value: () => rect,
    configurable: true
  });
  let value = 0;
  Object.defineProperty(scroller, 'scrollTop', {
    get: () => value,
    set: (v: number) => {
      value = Math.max(0, v);
    },
    configurable: true
  });
  container.appendChild(scroller);
  return scroller;
}

/**
 * 縦方向にページが並ぶ container + Virtuoso スクローラを作る（x 座標→ページの
 * stubElementFromPoint とは別系統）。elementFromPoint(x, y) は x を無視し、
 * y + scroller.scrollTop から行（ページ）を引く。
 */
function makeScrollContainer(pageCount: number, rowPx = 5) {
  const container = document.createElement('div');
  container.setPointerCapture = vi.fn();
  container.releasePointerCapture = vi.fn();
  document.body.appendChild(container);

  const scroller = appendScroller(container, { top: 0, bottom: 100 });

  const buttons: HTMLElement[] = [];
  for (let i = 0; i < pageCount; i += 1) {
    const button = document.createElement('button');
    button.setAttribute('data-page', String(i + 1));
    scroller.appendChild(button);
    buttons.push(button);
  }

  Object.defineProperty(document, 'elementFromPoint', {
    configurable: true,
    writable: true,
    value: (_x: number, y: number) => {
      const docY = y + scroller.scrollTop;
      const idx = Math.floor(docY / rowPx);
      return buttons[idx] ?? null;
    }
  });

  return { container, scroller, buttons };
}

function pointerEvent(
  type: string,
  opts: {
    clientX: number;
    clientY?: number;
    pointerId?: number;
    button?: number;
    pointerType?: string;
  }
): PointerEvent {
  const ev = new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    clientX: opts.clientX,
    clientY: opts.clientY ?? 0
  });
  // jsdom の PointerEvent は pointerId/pointerType/button を反映しないことがあるため明示的に上書きする
  Object.defineProperty(ev, 'pointerId', { value: opts.pointerId ?? 1, configurable: true });
  Object.defineProperty(ev, 'pointerType', {
    value: opts.pointerType ?? 'mouse',
    configurable: true
  });
  Object.defineProperty(ev, 'button', { value: opts.button ?? 0, configurable: true });
  return ev;
}

function down(
  target: HTMLElement,
  x: number,
  opts: Partial<Parameters<typeof pointerEvent>[1]> = {}
) {
  target.dispatchEvent(pointerEvent('pointerdown', { clientX: x, ...opts }));
}
function move(
  target: HTMLElement,
  x: number,
  opts: Partial<Parameters<typeof pointerEvent>[1]> = {}
) {
  target.dispatchEvent(pointerEvent('pointermove', { clientX: x, ...opts }));
}
function up(
  target: HTMLElement,
  x: number,
  opts: Partial<Parameters<typeof pointerEvent>[1]> = {}
) {
  target.dispatchEvent(pointerEvent('pointerup', { clientX: x, ...opts }));
}

function setup(pageCount: number, selected: ReadonlySet<number> = new Set(), touchSweep = false) {
  const { container, buttons } = makeContainer(pageCount);
  const onSweep = vi.fn();
  const containerRef = { current: container };
  const { unmount, rerender } = renderHook(
    (props: { selected: ReadonlySet<number>; touchSweep: boolean }) =>
      useSweepSelection(containerRef, {
        selected: props.selected,
        onSweep,
        touchSweep: props.touchSweep
      }),
    { initialProps: { selected, touchSweep } }
  );
  return { container, buttons, onSweep, unmount, rerender };
}

describe('useSweepSelection', () => {
  it('閾値未満の移動では onSweep が呼ばれない', () => {
    const { buttons, onSweep } = setup(5);
    act(() => {
      down(buttons[0], 5);
      move(buttons[0], 7); // 2px 移動、閾値4未満、同一セル内
    });
    expect(onSweep).not.toHaveBeenCalled();
  });

  it('4px 以上の移動で開始ページに true（未選択スタート）が届く', () => {
    const { buttons, onSweep } = setup(5);
    act(() => {
      down(buttons[0], 5);
      move(buttons[0], 9); // 4px 移動、同一セル内だが閾値到達
    });
    expect(onSweep).toHaveBeenCalledWith([1], true);
  });

  it('選択済みから始めると通過分は false で届く', () => {
    const { buttons, onSweep } = setup(5, new Set([1]));
    act(() => {
      down(buttons[0], 5);
      move(buttons[0], 9);
    });
    expect(onSweep).toHaveBeenCalledWith([1], false);
  });

  it('移動量が閾値未満でも別のサムネに入った時点で開始する', () => {
    const { buttons, onSweep } = setup(5);
    act(() => {
      down(buttons[0], 5); // page1
      move(buttons[1], 11); // page2 へ、移動量自体は 6px
    });
    expect(onSweep).toHaveBeenCalledWith([1], true);
    expect(onSweep).toHaveBeenCalledWith([2], true);
  });

  it('1 → 3 と撫でると [1] → [2,3] が届く（間を埋める）', () => {
    const { buttons, onSweep } = setup(5);
    act(() => {
      down(buttons[0], 5); // page1
      move(buttons[2], 25); // page3 へ移動、開始
    });
    expect(onSweep).toHaveBeenNthCalledWith(1, [1], true);
    expect(onSweep).toHaveBeenNthCalledWith(2, [2, 3], true);
  });

  it('大きく飛んでも間のページが埋まる', () => {
    const { buttons, onSweep } = setup(10);
    act(() => {
      down(buttons[0], 5); // page1
      move(buttons[1], 15); // page2 へ、開始
      move(buttons[7], 75); // page8 へ大ジャンプ
    });
    expect(onSweep).toHaveBeenNthCalledWith(1, [1], true);
    expect(onSweep).toHaveBeenNthCalledWith(2, [2], true);
    expect(onSweep).toHaveBeenNthCalledWith(3, [3, 4, 5, 6, 7, 8], true);
  });

  it('始点へ戻すと通過ページが元に戻る: 1 → 3 → 1 で最後に [2,3] が false で届く', () => {
    const { buttons, onSweep } = setup(5);
    act(() => {
      down(buttons[0], 5); // page1（アンカー）
      move(buttons[2], 25); // page3 へ（開始・[1]true → [2,3]true）
      move(buttons[0], 5); // page1 へ戻る（範囲は{1,1}に縮む）
    });
    expect(onSweep).toHaveBeenLastCalledWith([2, 3], false);
  });

  it('アンカーを越えると向きが変わる: 5 → 7 → 3 で [6,7] が false、[3,4] が true で届く', () => {
    const { buttons, onSweep } = setup(10);
    act(() => {
      down(buttons[4], 45); // page5（アンカー）
      move(buttons[6], 65); // page7 へ
      move(buttons[2], 25); // page3 へ（アンカーの反対側）
    });
    expect(onSweep).toHaveBeenCalledWith([6, 7], false);
    expect(onSweep).toHaveBeenCalledWith([3, 4], true);
  });

  it('元から選択済みのページは範囲から外れても選択のまま: selected={3} で 1→4→2 と動かすと [3] が true、[4] が false で届く', () => {
    const { buttons, onSweep } = setup(5, new Set([3]));
    act(() => {
      down(buttons[0], 5); // page1（アンカー、未選択スタート）
      move(buttons[3], 35); // page4 へ（[1,2,3,4] true のはずだが 3 は既選択なので変化なし扱い）
      move(buttons[1], 15); // page2 へ戻る（4 が外れる）
    });
    expect(onSweep).toHaveBeenCalledWith([3], true);
    expect(onSweep).toHaveBeenCalledWith([4], false);
  });

  it('解除スイープで戻すと選択が戻る: selected={1,2,3} で 1→3→1 と動かすと最後に [2,3] が true で届く', () => {
    const { buttons, onSweep } = setup(5, new Set([1, 2, 3]));
    act(() => {
      down(buttons[0], 5); // page1（アンカー、既選択スタート＝解除方向）
      move(buttons[2], 25); // page3 へ（[1,2,3] すべて false 方向）
      move(buttons[0], 5); // page1 へ戻る
    });
    expect(onSweep).toHaveBeenLastCalledWith([2, 3], true);
  });

  it('余白（hit が null）へ出ても範囲は据え置き（呼び出しが増えない）', () => {
    const { buttons, container, onSweep } = setup(5);
    act(() => {
      down(buttons[0], 5); // page1
      move(buttons[2], 25); // page3 へ（成立）
    });
    const callsAtRange = onSweep.mock.calls.length;
    act(() => {
      container.dispatchEvent(pointerEvent('pointermove', { clientX: 500, pointerId: 1 })); // 余白
    });
    expect(onSweep.mock.calls.length).toBe(callsAtRange);
  });

  it('pointerType: touch は完全に無視される', () => {
    const { buttons, onSweep } = setup(5);
    act(() => {
      down(buttons[0], 5, { pointerType: 'touch' });
      move(buttons[0], 20, { pointerType: 'touch' });
    });
    expect(onSweep).not.toHaveBeenCalled();
  });

  it('button !== 0 は無視される', () => {
    const { buttons, onSweep } = setup(5);
    act(() => {
      down(buttons[0], 5, { button: 2 });
      move(buttons[0], 20);
    });
    expect(onSweep).not.toHaveBeenCalled();
  });

  it('余白（data-page 無し）から始めたら何も起きない', () => {
    const { container, onSweep } = setup(5);
    act(() => {
      down(container, 500); // stub は範囲外 index で null を返す
      move(container, 520);
    });
    expect(onSweep).not.toHaveBeenCalled();
  });

  it('スイープ成立時にだけ setPointerCapture が呼ばれる（閾値未満では呼ばれない）', () => {
    const { container, buttons } = setup(5);
    act(() => {
      down(buttons[0], 5);
      move(buttons[0], 7); // 閾値未満
    });
    expect(container.setPointerCapture).not.toHaveBeenCalled();
    act(() => {
      move(buttons[0], 9); // 閾値到達
    });
    expect(container.setPointerCapture).toHaveBeenCalledWith(1);
  });

  it('スイープ後のclickは1回だけ止まる（2回目のclickは通る）', () => {
    const { buttons } = setup(5);
    act(() => {
      down(buttons[0], 5);
      move(buttons[0], 9); // スイープ成立
      up(buttons[0], 9);
    });
    const click1 = new MouseEvent('click', { bubbles: true, cancelable: true });
    let click1Reached = false;
    buttons[0].addEventListener('click', () => {
      click1Reached = true;
    });
    act(() => {
      buttons[0].dispatchEvent(click1);
    });
    expect(click1.defaultPrevented).toBe(true);
    expect(click1Reached).toBe(false);

    const click2 = new MouseEvent('click', { bubbles: true, cancelable: true });
    let click2Reached = false;
    buttons[0].addEventListener('click', () => {
      click2Reached = true;
    });
    act(() => {
      buttons[0].dispatchEvent(click2);
    });
    expect(click2.defaultPrevented).toBe(false);
    expect(click2Reached).toBe(true);
  });

  it('スイープが起きなかった（タップ）ときのclickは止めない', () => {
    const { buttons } = setup(5);
    act(() => {
      down(buttons[0], 5);
      up(buttons[0], 5); // 移動なし＝タップ
    });
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    let clickReached = false;
    buttons[0].addEventListener('click', () => {
      clickReached = true;
    });
    act(() => {
      buttons[0].dispatchEvent(click);
    });
    expect(click.defaultPrevented).toBe(false);
    expect(clickReached).toBe(true);
  });

  it('pointercancel 後の click も止まる / unmount でリスナが外れる（自動スクロールも止まる）', () => {
    const { container, buttons, onSweep, unmount } = setup(5);
    act(() => {
      down(buttons[0], 5);
      move(buttons[0], 9); // スイープ成立
      buttons[0].dispatchEvent(pointerEvent('pointercancel', { clientX: 9, pointerId: 1 }));
    });
    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    act(() => {
      buttons[0].dispatchEvent(click);
    });
    expect(click.defaultPrevented).toBe(true);

    // 2周目: 端ゾーンで自動スクロールを開始させたまま pointerup を待たず unmount する
    const scroller = appendScroller(container, { top: 0, bottom: 100 });
    act(() => {
      down(buttons[1], 15);
      move(buttons[1], 30, { clientY: 98 }); // スイープ成立 + 自動スクロール開始（下端ゾーン相当）
    });
    act(() => {
      flushFrame(16);
    });
    const scrollTopBeforeUnmount = scroller.scrollTop;
    expect(scrollTopBeforeUnmount).toBeGreaterThan(0);

    unmount();
    act(() => {
      flushFrame(100); // cleanup で stop() 済みのため何も起きないはず
    });
    expect(scroller.scrollTop).toBe(scrollTopBeforeUnmount);

    onSweep.mockClear();
    act(() => {
      down(buttons[2], 25);
      move(buttons[2], 45);
    });
    expect(onSweep).not.toHaveBeenCalled();
  });

  it('touchSweep が true なら touch の4px以上の移動で開始ページに true が届く', () => {
    const { buttons, onSweep } = setup(5, new Set(), true);
    act(() => {
      down(buttons[0], 5, { pointerType: 'touch' });
      move(buttons[0], 9, { pointerType: 'touch' });
    });
    expect(onSweep).toHaveBeenCalledWith([1], true);
  });

  it('touchSweep が true でもマウスは従来どおり効く', () => {
    const { buttons, onSweep } = setup(5, new Set(), true);
    act(() => {
      down(buttons[0], 5);
      move(buttons[0], 9);
    });
    expect(onSweep).toHaveBeenCalledWith([1], true);
  });

  it('touchSweep 中の touch タップ（移動なし）は onSweep を呼ばず、直後の click も止めない', () => {
    const { buttons, onSweep } = setup(5, new Set(), true);
    act(() => {
      down(buttons[0], 5, { pointerType: 'touch' });
      up(buttons[0], 5, { pointerType: 'touch' });
    });
    expect(onSweep).not.toHaveBeenCalled();

    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    let clickReached = false;
    buttons[0].addEventListener('click', () => {
      clickReached = true;
    });
    act(() => {
      buttons[0].dispatchEvent(click);
    });
    expect(click.defaultPrevented).toBe(false);
    expect(clickReached).toBe(true);
  });

  it('button（サムネ要素）を target とする lostpointercapture が bubble してもジェスチャは切れない', () => {
    const { buttons, onSweep } = setup(5, new Set(), true);
    act(() => {
      down(buttons[0], 5, { pointerType: 'touch' });
      move(buttons[0], 9, { pointerType: 'touch' }); // スイープ成立
    });
    act(() => {
      buttons[0].dispatchEvent(
        new PointerEvent('lostpointercapture', { bubbles: true, pointerId: 1 })
      );
    });
    act(() => {
      move(buttons[1], 15, { pointerType: 'touch' }); // page2 へ
    });
    expect(onSweep).toHaveBeenCalledWith([2], true);
  });

  it('container 自身を target とする lostpointercapture では中断される（続く move は届かず click も止まる）', () => {
    const { container, buttons, onSweep } = setup(5, new Set(), true);
    act(() => {
      down(buttons[0], 5, { pointerType: 'touch' });
      move(buttons[0], 9, { pointerType: 'touch' }); // スイープ成立
    });
    act(() => {
      container.dispatchEvent(
        new PointerEvent('lostpointercapture', { bubbles: true, pointerId: 1 })
      );
    });
    onSweep.mockClear();
    act(() => {
      move(buttons[1], 15, { pointerType: 'touch' });
    });
    expect(onSweep).not.toHaveBeenCalled();

    const click = new MouseEvent('click', { bubbles: true, cancelable: true });
    act(() => {
      buttons[0].dispatchEvent(click);
    });
    expect(click.defaultPrevented).toBe(true);
  });

  it('touch のジェスチャ中の contextmenu は抑止される（defaultPrevented）', () => {
    const { container, buttons } = setup(5, new Set(), true);
    act(() => {
      down(buttons[0], 5, { pointerType: 'touch' });
    });
    const evt = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    act(() => {
      container.dispatchEvent(evt);
    });
    expect(evt.defaultPrevented).toBe(true);
  });

  it('マウスのジェスチャ中 / ジェスチャ外の contextmenu は止めない', () => {
    const { container, buttons } = setup(5, new Set(), true);
    const outsideEvt = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    act(() => {
      container.dispatchEvent(outsideEvt);
    });
    expect(outsideEvt.defaultPrevented).toBe(false);

    act(() => {
      down(buttons[0], 5); // mouse
    });
    const mouseEvt = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    act(() => {
      container.dispatchEvent(mouseEvt);
    });
    expect(mouseEvt.defaultPrevented).toBe(false);
  });
});

describe('端の自動スクロール', () => {
  it('下端ゾーンで指を止めるとスクロールし、送られてきたページが範囲に入る', () => {
    const { container, scroller } = makeScrollContainer(40);
    const onSweep = vi.fn();
    const containerRef = { current: container };
    renderHook(() => useSweepSelection(containerRef, { selected: new Set(), onSweep }));

    act(() => {
      down(container, 0, { clientY: 70 }); // page15（アンカー）
      move(container, 0, { clientY: 98 }); // page20 へ（下端ゾーン相当）、成立 + 自動スクロール開始
    });
    expect(scroller.scrollTop).toBe(0);
    const callsBeforeFrame = onSweep.mock.calls.length;

    act(() => {
      flushFrame(16);
    });
    expect(scroller.scrollTop).toBeGreaterThan(0);
    // 指を止めたまま（move を追加発火せず）フレームだけ進めても、送られてきたページが範囲に入る
    expect(onSweep.mock.calls.length).toBeGreaterThan(callsBeforeFrame);
  });

  it('上端ゾーンでは scrollTop が減る', () => {
    const { container, scroller } = makeScrollContainer(80);
    scroller.scrollTop = 200; // 事前にスクロールした状態を作る
    const onSweep = vi.fn();
    const containerRef = { current: container };
    renderHook(() => useSweepSelection(containerRef, { selected: new Set(), onSweep }));

    act(() => {
      down(container, 0, { clientY: 50 });
      move(container, 0, { clientY: 10 }); // 上端ゾーン相当、成立 + 自動スクロール開始
    });
    act(() => {
      flushFrame(16);
    });
    expect(scroller.scrollTop).toBeLessThan(200);
  });

  it('端から離れると止まる（以後フレームを進めても scrollTop が変わらない）', () => {
    const { container, scroller } = makeScrollContainer(40);
    const onSweep = vi.fn();
    const containerRef = { current: container };
    renderHook(() => useSweepSelection(containerRef, { selected: new Set(), onSweep }));

    act(() => {
      down(container, 0, { clientY: 70 });
      move(container, 0, { clientY: 98 }); // 下端ゾーンで開始
    });
    act(() => {
      flushFrame(16);
    });
    const afterFirst = scroller.scrollTop;
    expect(afterFirst).toBeGreaterThan(0);

    act(() => {
      move(container, 0, { clientY: 50 }); // 中央（端ゾーン外）へ離れる
    });
    act(() => {
      flushFrame(100);
    });
    expect(scroller.scrollTop).toBe(afterFirst);
  });

  it('pointerup でループが止まる', () => {
    const { container, scroller } = makeScrollContainer(40);
    const onSweep = vi.fn();
    const containerRef = { current: container };
    renderHook(() => useSweepSelection(containerRef, { selected: new Set(), onSweep }));

    act(() => {
      down(container, 0, { clientY: 70 });
      move(container, 0, { clientY: 98 }); // 下端ゾーンで開始
    });
    act(() => {
      flushFrame(16);
    });
    const afterFirst = scroller.scrollTop;
    expect(afterFirst).toBeGreaterThan(0);

    act(() => {
      up(container, 0, { clientY: 98 });
    });
    act(() => {
      flushFrame(100);
    });
    expect(scroller.scrollTop).toBe(afterFirst);
  });

  it('スクローラが無ければ自動スクロールしない（例外を投げない）', () => {
    const { buttons, onSweep } = setup(5); // 既存の x 座標ヘルパ（スクローラ無し）
    expect(() => {
      act(() => {
        down(buttons[0], 5);
        move(buttons[0], 9); // 成立 → attach() で scroller は null → update() は何もしない
      });
    }).not.toThrow();
    expect(onSweep).toHaveBeenCalledWith([1], true);
  });
});
