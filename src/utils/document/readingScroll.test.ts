import { describe, it, expect } from 'vitest';
import {
  readingAxisOf,
  readingDistanceFromRects,
  toNativePos,
  toReadingBox,
  wheelToReadingDelta,
  type NativeBox,
  type ReadingAxis
} from './readingScroll';

/** 全長 3000 / 表示 1000 → 読み進み量の最大は 2000 */
const box = (nativePos: number): NativeBox => ({
  nativePos,
  scrollExtent: 3000,
  clientExtent: 1000
});

const AXES: { name: string; axis: ReadingAxis; nativeAt: (reading: number) => number }[] = [
  { name: '横書き（縦スクロール）', axis: { kind: 'block-y' }, nativeAt: r => r },
  {
    name: '縦書き / negative（現行ブラウザ）',
    axis: { kind: 'inline-x-rtl', model: 'negative' },
    nativeAt: r => -r
  },
  {
    name: '縦書き / default（旧 Blink）',
    axis: { kind: 'inline-x-rtl', model: 'default' },
    nativeAt: r => 2000 - r
  },
  {
    name: '縦書き / reverse（旧 IE 系）',
    axis: { kind: 'inline-x-rtl', model: 'reverse' },
    nativeAt: r => r
  }
];

describe('toReadingBox / toNativePos', () => {
  for (const { name, axis, nativeAt } of AXES) {
    describe(name, () => {
      it.each([0, 1000, 2000])('読み進み量 %d のネイティブ座標へ変換できる', reading => {
        expect(toNativePos(reading, box(0), axis)).toBe(nativeAt(reading));
      });

      it.each([0, 1000, 2000])('ネイティブ座標から読み進み量 %d を復元できる（往復が恒等）', reading => {
        const native = nativeAt(reading);
        expect(toReadingBox(box(native), axis).pos).toBe(reading);
      });

      it('先頭は 0 / 末尾は max、読み進むほど増える', () => {
        const head = toReadingBox(box(nativeAt(0)), axis);
        const tail = toReadingBox(box(nativeAt(2000)), axis);
        expect(head.pos).toBe(0);
        expect(tail.pos).toBe(2000);
        expect(head.max).toBe(2000);
      });

      it('範囲外のネイティブ座標は 0..max にクランプされる', () => {
        expect(toReadingBox(box(nativeAt(-500)), axis).pos).toBe(0);
        expect(toReadingBox(box(nativeAt(2500)), axis).pos).toBe(2000);
      });
    });
  }

  it('コンテンツが表示領域以下なら max は 0（負にならない）', () => {
    const short: NativeBox = { nativePos: 0, scrollExtent: 800, clientExtent: 1000 };
    expect(toReadingBox(short, { kind: 'block-y' }).max).toBe(0);
    expect(toReadingBox(short, { kind: 'inline-x-rtl', model: 'negative' }).max).toBe(0);
  });

  it('clientExtent / scrollExtent はそのまま引き継がれる', () => {
    const r = toReadingBox(box(-500), { kind: 'inline-x-rtl', model: 'negative' });
    expect(r.clientExtent).toBe(1000);
    expect(r.scrollExtent).toBe(3000);
  });
});

describe('readingDistanceFromRects', () => {
  const container = { top: 100, right: 900 };

  it('横書きは上端が基準（下にあるほど読み進んでいる）', () => {
    const axis: ReadingAxis = { kind: 'block-y' };
    expect(readingDistanceFromRects({ top: 100, right: 0 }, container, 0, axis)).toBe(0);
    expect(readingDistanceFromRects({ top: 400, right: 0 }, container, 0, axis)).toBe(300);
  });

  it('縦書きは右端が基準（左にあるほど読み進んでいる）', () => {
    const axis: ReadingAxis = { kind: 'inline-x-rtl', model: 'negative' };
    expect(readingDistanceFromRects({ top: 0, right: 900 }, container, 0, axis)).toBe(0);
    expect(readingDistanceFromRects({ top: 0, right: 600 }, container, 0, axis)).toBe(300);
  });

  it('スクロール済みなら読み進み量が加算される（コンテンツ先頭からの距離になる）', () => {
    expect(
      readingDistanceFromRects({ top: 100, right: 0 }, container, 5000, { kind: 'block-y' })
    ).toBe(5000);
    expect(
      readingDistanceFromRects({ top: 0, right: 900 }, container, 5000, {
        kind: 'inline-x-rtl',
        model: 'negative'
      })
    ).toBe(5000);
  });
});

describe('wheelToReadingDelta', () => {
  const wheel = (deltaY: number, deltaX = 0, deltaMode = 0) => ({ deltaY, deltaX, deltaMode });

  it('ホイール下（deltaY 正）は読み進む向き', () => {
    expect(wheelToReadingDelta(wheel(120), 1000)).toBe(120);
  });

  it('ホイール上（deltaY 負）は戻る向き', () => {
    expect(wheelToReadingDelta(wheel(-120), 1000)).toBe(-120);
  });

  it('トラックパッドの右フリック（deltaX 正）は縦書きでは戻る向きなので符号が反転する', () => {
    expect(wheelToReadingDelta(wheel(0, 120), 1000)).toBe(-120);
  });

  it('絶対値の大きい軸を支配軸として選ぶ', () => {
    expect(wheelToReadingDelta(wheel(100, 20), 1000)).toBe(100);
    expect(wheelToReadingDelta(wheel(20, 100), 1000)).toBe(-100);
  });

  it('deltaMode=1（行単位, Firefox）は行の高さで px に換算する', () => {
    expect(wheelToReadingDelta(wheel(3, 0, 1), 1000)).toBe(48);
  });

  it('deltaMode=2（ページ単位）は表示領域の 0.9 倍で px に換算する', () => {
    expect(wheelToReadingDelta(wheel(1, 0, 2), 1000)).toBe(900);
  });
});

describe('readingAxisOf', () => {
  it('横書きは縦スクロール軸', () => {
    expect(readingAxisOf('horizontal', 'negative')).toEqual({ kind: 'block-y' });
  });

  it('縦書きは横スクロール軸で、検出した RTL モデルを保持する', () => {
    expect(readingAxisOf('vertical', 'default')).toEqual({
      kind: 'inline-x-rtl',
      model: 'default'
    });
  });
});
