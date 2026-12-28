import { describe, expect, it } from 'vitest';
import {
  clampView,
  edgeChipSide,
  fitAll,
  fitRange,
  formatZoom,
  pan,
  sliderToSpan,
  spanToSlider,
  timeToX,
  xToTime,
  zoomAt,
  zoomFactor
} from './waveformView';

const D = 100;

describe('clampView', () => {
  it('幅と開始を収める', () => {
    expect(clampView({ startSec: -5, spanSec: 10 }, D)).toEqual({ startSec: 0, spanSec: 10 });
    expect(clampView({ startSec: 95, spanSec: 10 }, D)).toEqual({ startSec: 90, spanSec: 10 });
    expect(clampView({ startSec: 0, spanSec: 500 }, D)).toEqual({ startSec: 0, spanSec: 100 });
    expect(clampView({ startSec: 3, spanSec: 0.01 }, D).spanSec).toBeCloseTo(0.1);
  });
  it('duration が最小幅より短い', () => {
    expect(clampView({ startSec: 0, spanSec: 0.01 }, 0.05)).toEqual({ startSec: 0, spanSec: 0.05 });
  });
});

describe('zoomAt', () => {
  it('anchor の画面位置を保つ', () => {
    const v = { startSec: 20, spanSec: 40 };
    const z = zoomAt(v, 2, 30, D);
    expect(z.spanSec).toBeCloseTo(20);
    expect((30 - z.startSec) / z.spanSec).toBeCloseTo((30 - v.startSec) / v.spanSec);
  });
  it('縮小で全体を超えない', () => {
    expect(zoomAt({ startSec: 10, spanSec: 50 }, 0.1, 30, D)).toEqual({
      startSec: 0,
      spanSec: 100
    });
  });
  it('最小幅で止まる', () => {
    expect(zoomAt({ startSec: 10, spanSec: 0.2 }, 100, 10.1, D).spanSec).toBeCloseTo(0.1);
  });
});

describe('pan / fit', () => {
  it('pan は端で止まる', () => {
    expect(pan({ startSec: 10, spanSec: 20 }, -50, D).startSec).toBe(0);
    expect(pan({ startSec: 10, spanSec: 20 }, 500, D).startSec).toBe(80);
    expect(pan({ startSec: 10, spanSec: 20 }, 5, D).startSec).toBe(15);
  });
  it('fitRange は余白つきで中央に置く', () => {
    const v = fitRange(40, 60, D);
    expect(v.spanSec).toBeCloseTo(26);
    expect(v.startSec + v.spanSec / 2).toBeCloseTo(50);
  });
  it('fitRange は端で収まる・a>b でも動く', () => {
    expect(fitRange(0, 10, D).startSec).toBe(0);
    expect(fitRange(60, 40, D).spanSec).toBeCloseTo(26);
  });
  it('fitAll', () => {
    expect(fitAll(D)).toEqual({ startSec: 0, spanSec: 100 });
  });
});

describe('座標変換', () => {
  const v = { startSec: 10, spanSec: 20 };
  it('往復できる', () => {
    expect(timeToX(20, v, 400)).toBe(200);
    expect(xToTime(200, v, 400)).toBe(20);
    expect(timeToX(5, v, 400)).toBe(-100);
  });
});

describe('スライダー', () => {
  it('両端と往復', () => {
    expect(sliderToSpan(0, D)).toBeCloseTo(100);
    expect(sliderToSpan(1, D)).toBeCloseTo(0.1);
    expect(spanToSlider(100, D)).toBeCloseTo(0);
    expect(spanToSlider(0.1, D)).toBeCloseTo(1);
    for (const s of [0.1, 0.5, 0.83]) expect(spanToSlider(sliderToSpan(s, D), D)).toBeCloseTo(s);
  });
  it('範囲外は収める・短い曲は 0', () => {
    expect(spanToSlider(1000, D)).toBe(0);
    expect(spanToSlider(0.01, D)).toBe(1);
    expect(spanToSlider(0.05, 0.05)).toBe(0);
  });
});

describe('zoomFactor / formatZoom', () => {
  it('倍率', () => {
    expect(zoomFactor({ startSec: 0, spanSec: 25 }, D)).toBe(4);
  });
  it('表示文字列', () => {
    expect(formatZoom(1)).toBe('×1');
    expect(formatZoom(1.5)).toBe('×1.5');
    expect(formatZoom(32)).toBe('×32');
    expect(formatZoom(32.04)).toBe('×32');
    expect(formatZoom(9999)).toBe('×9999');
    expect(formatZoom(12000)).toBe('×1.2万');
    expect(formatZoom(100000)).toBe('×10万');
  });
});

describe('edgeChipSide', () => {
  const v = { startSec: 10, spanSec: 20 };
  it('左・右・範囲内（端含む）', () => {
    expect(edgeChipSide(9, v)).toBe('left');
    expect(edgeChipSide(31, v)).toBe('right');
    expect(edgeChipSide(10, v)).toBe('visible');
    expect(edgeChipSide(30, v)).toBe('visible');
  });
});
