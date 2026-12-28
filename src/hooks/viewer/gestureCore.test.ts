import { describe, it, expect, vi } from 'vitest';
import {
  TAP_THRESHOLD,
  VIEWER_INTERACTIVE_ATTR,
  pointerDistance,
  attachPointerHandlers
} from './gestureCore';

describe('TAP_THRESHOLD', () => {
  it('は 10 である', () => {
    expect(TAP_THRESHOLD).toBe(10);
  });
});

describe('pointerDistance', () => {
  it('同一点は 0', () => {
    expect(pointerDistance({ x: 5, y: 5 }, { x: 5, y: 5 })).toBe(0);
  });

  it('3-4-5 直角三角形で 5 を返す', () => {
    expect(pointerDistance({ x: 0, y: 0 }, { x: 3, y: 4 })).toBeCloseTo(5);
  });

  it('水平距離のみ', () => {
    expect(pointerDistance({ x: 0, y: 0 }, { x: 10, y: 0 })).toBeCloseTo(10);
  });
});

describe('attachPointerHandlers', () => {
  function makeEl() {
    const listeners = new Map<string, EventListener>();
    return {
      addEventListener: vi.fn((type: string, fn: EventListener) => {
        listeners.set(type, fn);
      }),
      removeEventListener: vi.fn((type: string) => {
        listeners.delete(type);
      }),
      listeners
    };
  }

  /** attachPointerHandlers が実際に登録した（ラップ後の）リスナーを取り出す */
  function listenerFor(el: ReturnType<typeof makeEl>, type: string): (e: PointerEvent) => void {
    const fn = el.listeners.get(type);
    if (!fn) throw new Error(`listener not registered for ${type}`);
    return fn as unknown as (e: PointerEvent) => void;
  }

  function interactiveTarget(): Element {
    const el = document.createElement('button');
    el.setAttribute(VIEWER_INTERACTIVE_ATTR, '');
    return el;
  }

  it('4 つのイベントリスナーを登録する（pointerdown/pointermove/pointerup/pointercancel）', () => {
    const el = makeEl();
    const handlers = { onDown: vi.fn(), onMove: vi.fn(), onUp: vi.fn() };
    attachPointerHandlers(el as unknown as HTMLElement, handlers);
    expect(el.addEventListener).toHaveBeenCalledTimes(4);
    const types = el.addEventListener.mock.calls.map(([type]) => type);
    expect(types).toEqual(['pointerdown', 'pointermove', 'pointerup', 'pointercancel']);
  });

  it('返り値の cleanup 関数で全リスナーを削除する', () => {
    const el = makeEl();
    const handlers = { onDown: vi.fn(), onMove: vi.fn(), onUp: vi.fn() };
    const cleanup = attachPointerHandlers(el as unknown as HTMLElement, handlers);
    cleanup();
    expect(el.removeEventListener).toHaveBeenCalledTimes(4);
  });

  // attachPointerHandlers は登録時に onDown/onMove/onUp をラップするため（操作部品の
  // 判定を挟むため）、登録される関数は handlers.onDown 等そのものではない。
  // 「委譲される」という振る舞いで確かめる（参照一致ではなく呼び出しで確かめる）
  it('操作部品でないポインタでは元の handlers（onDown/onMove/onUp）に委譲する', () => {
    const el = makeEl();
    const handlers = { onDown: vi.fn(), onMove: vi.fn(), onUp: vi.fn() };
    attachPointerHandlers(el as unknown as HTMLElement, handlers);

    const event = { pointerId: 1, target: null } as unknown as PointerEvent;
    listenerFor(el, 'pointerdown')(event);
    listenerFor(el, 'pointermove')(event);
    listenerFor(el, 'pointerup')(event);
    listenerFor(el, 'pointercancel')(event);

    expect(handlers.onDown).toHaveBeenCalledWith(event);
    expect(handlers.onMove).toHaveBeenCalledWith(event);
    expect(handlers.onUp).toHaveBeenCalledTimes(2); // pointerup と pointercancel の両方が onUp
  });

  it('操作部品（VIEWER_INTERACTIVE_ATTR）で始まったポインタは onDown を呼ばない', () => {
    const el = makeEl();
    const handlers = { onDown: vi.fn(), onMove: vi.fn(), onUp: vi.fn() };
    attachPointerHandlers(el as unknown as HTMLElement, handlers);

    const event = { pointerId: 7, target: interactiveTarget() } as unknown as PointerEvent;
    listenerFor(el, 'pointerdown')(event);

    expect(handlers.onDown).not.toHaveBeenCalled();
  });

  it('操作部品で始まった pointerId の move/up も素通しする（途中で target が変わっても）', () => {
    const el = makeEl();
    const handlers = { onDown: vi.fn(), onMove: vi.fn(), onUp: vi.fn() };
    attachPointerHandlers(el as unknown as HTMLElement, handlers);

    listenerFor(
      el,
      'pointerdown'
    )({
      pointerId: 7,
      target: interactiveTarget()
    } as unknown as PointerEvent);

    // ドラッグ中に操作部品の外へ出て target が変わっても、down 時に覚えた pointerId で判定する
    const movedEvent = {
      pointerId: 7,
      target: document.createElement('div')
    } as unknown as PointerEvent;
    listenerFor(el, 'pointermove')(movedEvent);
    listenerFor(el, 'pointerup')(movedEvent);

    expect(handlers.onMove).not.toHaveBeenCalled();
    expect(handlers.onUp).not.toHaveBeenCalled();
  });

  it('操作部品で始まった pointerId は pointercancel も素通しする', () => {
    const el = makeEl();
    const handlers = { onDown: vi.fn(), onMove: vi.fn(), onUp: vi.fn() };
    attachPointerHandlers(el as unknown as HTMLElement, handlers);

    listenerFor(
      el,
      'pointerdown'
    )({
      pointerId: 8,
      target: interactiveTarget()
    } as unknown as PointerEvent);
    listenerFor(el, 'pointercancel')({ pointerId: 8, target: null } as unknown as PointerEvent);

    expect(handlers.onUp).not.toHaveBeenCalled();
  });

  it('別の pointerId は操作部品の判定の影響を受けない', () => {
    const el = makeEl();
    const handlers = { onDown: vi.fn(), onMove: vi.fn(), onUp: vi.fn() };
    attachPointerHandlers(el as unknown as HTMLElement, handlers);

    listenerFor(
      el,
      'pointerdown'
    )({
      pointerId: 1,
      target: interactiveTarget()
    } as unknown as PointerEvent);

    const otherEvent = { pointerId: 2, target: null } as unknown as PointerEvent;
    listenerFor(el, 'pointerdown')(otherEvent);

    expect(handlers.onDown).toHaveBeenCalledTimes(1);
    expect(handlers.onDown).toHaveBeenCalledWith(otherEvent);
  });

  it('pointerup で素通し対象から外れたら、同じ pointerId を再利用しても素通しされない', () => {
    const el = makeEl();
    const handlers = { onDown: vi.fn(), onMove: vi.fn(), onUp: vi.fn() };
    attachPointerHandlers(el as unknown as HTMLElement, handlers);

    listenerFor(
      el,
      'pointerdown'
    )({
      pointerId: 3,
      target: interactiveTarget()
    } as unknown as PointerEvent);
    listenerFor(el, 'pointerup')({ pointerId: 3, target: null } as unknown as PointerEvent);

    const reused = { pointerId: 3, target: null } as unknown as PointerEvent;
    listenerFor(el, 'pointerdown')(reused);
    expect(handlers.onDown).toHaveBeenCalledWith(reused);
  });
});
