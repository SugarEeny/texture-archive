import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  SWEEP_MIN_SPEED_PX_PER_SEC,
  SWEEP_MAX_SPEED_PX_PER_SEC,
  findSweepScroller,
  edgeVelocity,
  createSweepAutoScroll
} from './sweepAutoScroll';

/** clamp 付き scrollTop と固定矩形を持つ、data-virtuoso-scroller 属性付きの要素を作る */
function makeScroller(
  over: Partial<{ top: number; bottom: number; height: number }> = {}
): HTMLElement {
  const el = document.createElement('div');
  el.setAttribute('data-virtuoso-scroller', '');
  const top = over.top ?? 0;
  const height = over.height ?? 400;
  const bottom = over.bottom ?? top + height;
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
  Object.defineProperty(el, 'getBoundingClientRect', { value: () => rect, configurable: true });
  let value = 0;
  Object.defineProperty(el, 'scrollTop', {
    get: () => value,
    set: (v: number) => {
      value = Math.max(0, v);
    },
    configurable: true
  });
  return el;
}

/** scroller を子に持つ container を document に接続して返す（isConnected を true にするため） */
function makeContainer(scroller: HTMLElement | null): HTMLElement {
  const container = document.createElement('div');
  if (scroller) container.appendChild(scroller);
  document.body.appendChild(container);
  return container;
}

function rect(over: Partial<{ top: number; bottom: number; height: number }> = {}): DOMRect {
  const top = over.top ?? 0;
  const height = over.height ?? 400;
  const bottom = over.bottom ?? top + height;
  return {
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
}

describe('findSweepScroller', () => {
  it('data-virtuoso-scroller を持つ子要素を見つける', () => {
    const scroller = makeScroller();
    const container = makeContainer(scroller);
    expect(findSweepScroller(container)).toBe(scroller);
  });

  it('無ければ null', () => {
    const container = makeContainer(null);
    expect(findSweepScroller(container)).toBeNull();
  });
});

describe('edgeVelocity', () => {
  it('中央は 0', () => {
    expect(edgeVelocity(200, rect())).toBe(0);
  });

  it('下端ゾーンは正', () => {
    expect(edgeVelocity(390, rect())).toBeGreaterThan(0); // bottom=400, d=10<edge(48)
  });

  it('上端ゾーンは負', () => {
    expect(edgeVelocity(10, rect())).toBeLessThan(0); // top=0, d=10<edge(48)
  });

  it('矩形外は最大速度', () => {
    expect(edgeVelocity(-50, rect())).toBe(-SWEEP_MAX_SPEED_PX_PER_SEC);
    expect(edgeVelocity(450, rect())).toBe(SWEEP_MAX_SPEED_PX_PER_SEC);
  });

  it('ゾーン境界ぎわでも下限速度以上', () => {
    // edge=48、d=47（境界のすぐ内側）→ t はほぼ 0 だが速度は MIN 以上を保つ
    const v = edgeVelocity(400 - 47, rect());
    expect(Math.abs(v)).toBeGreaterThanOrEqual(SWEEP_MIN_SPEED_PX_PER_SEC);
  });

  it('容器が低いとゾーンは高さの 1/4', () => {
    // height=40 → edge=min(48,10)=10。d=15 は edge=48 なら入るが edge=10 なら外
    expect(edgeVelocity(115, rect({ top: 100, height: 40 }))).toBe(0);
  });
});

describe('createSweepAutoScroll', () => {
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
    vi.unstubAllGlobals();
  });

  it('update で rAF が回り scrollTop が増える', () => {
    const auto = createSweepAutoScroll(vi.fn());
    const scroller = makeScroller();
    const container = makeContainer(scroller);
    auto.attach(container);
    auto.update(390); // 下端ゾーン
    expect(scroller.scrollTop).toBe(0);
    flushFrame(16);
    expect(scroller.scrollTop).toBeGreaterThan(0);
  });

  it('dt に比例する（16ms と 32ms で 2 倍）', () => {
    const auto = createSweepAutoScroll(vi.fn());
    const scroller = makeScroller();
    const container = makeContainer(scroller);
    auto.attach(container);
    auto.update(390);
    flushFrame(16); // 初回 dt = 16（固定）
    const afterFirst = scroller.scrollTop;
    flushFrame(48); // dt = 48 - 16 = 32
    const secondDelta = scroller.scrollTop - afterFirst;
    expect(secondDelta).toBe(afterFirst * 2);
  });

  it('scrollTop が変わったフレームで onScrolled が呼ばれる', () => {
    const onScrolled = vi.fn();
    const auto = createSweepAutoScroll(onScrolled);
    const container = makeContainer(makeScroller());
    auto.attach(container);
    auto.update(390);
    flushFrame(16);
    expect(onScrolled).toHaveBeenCalledTimes(1);
  });

  it('速度 0 の update でループが止まる', () => {
    const auto = createSweepAutoScroll(vi.fn());
    const scroller = makeScroller();
    const container = makeContainer(scroller);
    auto.attach(container);
    auto.update(390); // ループ開始
    auto.update(200); // 中央（速度 0）→ cancel
    flushFrame(100); // 既にキューは空のはず
    expect(scroller.scrollTop).toBe(0);
  });

  it('stop() 後はフレームを進めても動かない', () => {
    const auto = createSweepAutoScroll(vi.fn());
    const scroller = makeScroller();
    const container = makeContainer(scroller);
    auto.attach(container);
    auto.update(390);
    flushFrame(16);
    const afterOneTick = scroller.scrollTop;
    auto.stop();
    flushFrame(100);
    expect(scroller.scrollTop).toBe(afterOneTick);
  });

  it('スクローラが DOM から外れたら止まる', () => {
    const onScrolled = vi.fn();
    const auto = createSweepAutoScroll(onScrolled);
    const scroller = makeScroller();
    const container = makeContainer(scroller);
    auto.attach(container);
    auto.update(390);
    flushFrame(16);
    const afterOneTick = scroller.scrollTop;
    container.remove(); // isConnected が false になる
    onScrolled.mockClear();
    flushFrame(100); // tick が isConnected を見て止まる
    expect(scroller.scrollTop).toBe(afterOneTick);
    expect(onScrolled).not.toHaveBeenCalled();
    flushFrame(150); // 以後キューは空
    expect(onScrolled).not.toHaveBeenCalled();
  });
});
