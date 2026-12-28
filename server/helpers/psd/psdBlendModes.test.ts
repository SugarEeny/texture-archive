// @vitest-environment node
import { describe, it, expect } from 'vitest';
import {
  blendPixel,
  resolveBlendModeId,
  getSeparableChannelFn,
  blendNonSeparableInto,
  type RgbColor,
  type BlendModeId
} from './psdBlendModes';

const SEPARABLE_IDS: BlendModeId[] = [
  'normal',
  'darken',
  'multiply',
  'colorBurn',
  'linearBurn',
  'lighten',
  'screen',
  'colorDodge',
  'linearDodge',
  'overlay',
  'softLight',
  'hardLight',
  'vividLight',
  'linearLight',
  'pinLight',
  'hardMix',
  'difference',
  'exclusion',
  'subtract',
  'divide'
];
const NON_SEPARABLE_IDS: BlendModeId[] = [
  'darkerColor',
  'lighterColor',
  'hue',
  'saturation',
  'color',
  'luminosity'
];

const c = (r: number, g: number, b: number): RgbColor => ({ r, g, b });

/** 各チャンネルを許容誤差付きで比較する（浮動小数の丸め誤差を吸収する） */
function expectRgbClose(actual: RgbColor, expected: RgbColor, precision = 9): void {
  expect(actual.r).toBeCloseTo(expected.r, precision);
  expect(actual.g).toBeCloseTo(expected.g, precision);
  expect(actual.b).toBeCloseTo(expected.b, precision);
}

describe('resolveBlendModeId', () => {
  it('既知の psd 文字列を解決する', () => {
    expect(resolveBlendModeId('multiply')).toEqual({ id: 'multiply', known: true });
    expect(resolveBlendModeId('color burn')).toEqual({ id: 'colorBurn', known: true });
    expect(resolveBlendModeId('normal')).toEqual({ id: 'normal', known: true });
  });

  it('未知のモード（dissolve・pass through・未定義）は normal + known:false にフォールバックする', () => {
    expect(resolveBlendModeId('dissolve')).toEqual({ id: 'normal', known: false });
    expect(resolveBlendModeId('pass through')).toEqual({ id: 'normal', known: false });
    expect(resolveBlendModeId('linear height')).toEqual({ id: 'normal', known: false });
    expect(resolveBlendModeId(undefined)).toEqual({ id: 'normal', known: false });
    expect(resolveBlendModeId('nonexistent-mode')).toEqual({ id: 'normal', known: false });
  });
});

describe('blendPixel: 分離型（各チャンネル独立）', () => {
  it('normal は cs をそのまま返す', () => {
    expect(blendPixel('normal', c(0.9, 0.1, 0.5), c(0.2, 0.7, 0.3))).toEqual(c(0.2, 0.7, 0.3));
  });

  it('multiply(.5,.5) = .25', () => {
    expect(blendPixel('multiply', c(0.5, 0.5, 0.5), c(0.5, 0.5, 0.5))).toEqual(c(0.25, 0.25, 0.25));
  });

  it('darken / lighten はチャンネルごとの min / max', () => {
    expect(blendPixel('darken', c(0.8, 0.2, 0.5), c(0.3, 0.6, 0.5))).toEqual(c(0.3, 0.2, 0.5));
    expect(blendPixel('lighten', c(0.8, 0.2, 0.5), c(0.3, 0.6, 0.5))).toEqual(c(0.8, 0.6, 0.5));
  });

  it('color dodge の端: cb=0 なら 0、cs=1 なら 1', () => {
    expect(blendPixel('colorDodge', c(0, 0, 0), c(0.7, 0.7, 0.7))).toEqual(c(0, 0, 0));
    expect(blendPixel('colorDodge', c(0.3, 0.3, 0.3), c(1, 1, 1))).toEqual(c(1, 1, 1));
  });

  it('color burn の端: cb=1 なら 1、cs=0 なら 0（0/0 で NaN にならない）', () => {
    expect(blendPixel('colorBurn', c(1, 1, 1), c(0.4, 0.4, 0.4))).toEqual(c(1, 1, 1));
    expect(blendPixel('colorBurn', c(0.4, 0.4, 0.4), c(0, 0, 0))).toEqual(c(0, 0, 0));
  });

  it('linear burn / linear dodge は加減算をクランプする', () => {
    expect(blendPixel('linearBurn', c(0.2, 0.2, 0.2), c(0.3, 0.3, 0.3))).toEqual(c(0, 0, 0));
    expect(blendPixel('linearDodge', c(0.8, 0.8, 0.8), c(0.5, 0.5, 0.5))).toEqual(c(1, 1, 1));
  });

  it('screen', () => {
    expectRgbClose(blendPixel('screen', c(0.5, 0.5, 0.5), c(0.5, 0.5, 0.5)), c(0.75, 0.75, 0.75));
  });

  it('overlay は cb<=0.5 と cb>0.5 で式が切り替わる', () => {
    expectRgbClose(blendPixel('overlay', c(0.3, 0.3, 0.3), c(0.4, 0.4, 0.4)), c(0.24, 0.24, 0.24));
    expectRgbClose(blendPixel('overlay', c(0.7, 0.7, 0.7), c(0.4, 0.4, 0.4)), c(0.64, 0.64, 0.64));
  });

  it('soft light: cs=0.5 は恒等（Photoshop 式の中立点）', () => {
    expectRgbClose(blendPixel('softLight', c(0.3, 0.3, 0.3), c(0.5, 0.5, 0.5)), c(0.3, 0.3, 0.3));
  });

  it('soft light: Photoshop の正確な式（cb<=0.25 の D(x) 分岐、手計算で検算済み）', () => {
    expectRgbClose(
      blendPixel('softLight', c(0.2, 0.2, 0.2), c(0.8, 0.8, 0.8)),
      c(0.3488, 0.3488, 0.3488)
    );
  });

  it('soft light: cb>0.25 側は sqrt(cb) 分岐', () => {
    expectRgbClose(
      blendPixel('softLight', c(0.6, 0.6, 0.6), c(0.8, 0.8, 0.8)),
      c(0.70475800154489, 0.70475800154489, 0.70475800154489)
    );
  });

  it('hard light はチャンネルの cs<=0.5 で切り替わる', () => {
    expectRgbClose(blendPixel('hardLight', c(0.5, 0.5, 0.5), c(0.3, 0.3, 0.3)), c(0.3, 0.3, 0.3));
  });

  it('vivid light は colorBurn/colorDodge の合成', () => {
    expectRgbClose(blendPixel('vividLight', c(0.5, 0.5, 0.5), c(0.5, 0.5, 0.5)), c(0.5, 0.5, 0.5));
  });

  it('linear light はクランプされた加減算', () => {
    expect(blendPixel('linearLight', c(0.3, 0.3, 0.3), c(0.9, 0.9, 0.9))).toEqual(c(1, 1, 1));
  });

  it('pin light は cs<=0.5 で darken、cs>0.5 で lighten 相当', () => {
    expectRgbClose(blendPixel('pinLight', c(0.6, 0.6, 0.6), c(0.2, 0.2, 0.2)), c(0.4, 0.4, 0.4));
  });

  it('hard mix は 0 か 1 の二値になる', () => {
    expectRgbClose(blendPixel('hardMix', c(0.3, 0.3, 0.3), c(0.3, 0.3, 0.3)), c(0, 0, 0));
    expectRgbClose(blendPixel('hardMix', c(0.6, 0.6, 0.6), c(0.6, 0.6, 0.6)), c(1, 1, 1));
  });

  it('difference / exclusion / subtract', () => {
    expectRgbClose(blendPixel('difference', c(0.7, 0.7, 0.7), c(0.4, 0.4, 0.4)), c(0.3, 0.3, 0.3));
    expectRgbClose(blendPixel('exclusion', c(0.5, 0.5, 0.5), c(0.5, 0.5, 0.5)), c(0.5, 0.5, 0.5));
    expect(blendPixel('subtract', c(0.3, 0.3, 0.3), c(0.7, 0.7, 0.7))).toEqual(c(0, 0, 0));
  });

  it('divide: cs=0 の端は cb で 0/1 が決まり、通常時は cb/cs をクランプする', () => {
    expect(blendPixel('divide', c(0, 0, 0), c(0, 0, 0))).toEqual(c(0, 0, 0));
    expect(blendPixel('divide', c(0.3, 0.3, 0.3), c(0, 0, 0))).toEqual(c(1, 1, 1));
  });
});

describe('blendPixel: 非分離型（3チャンネルまとめて1つの結果を決める）', () => {
  it('darker color / lighter color は明るさで画素そのものを選ぶ（チャンネルごとの min/max ではない）', () => {
    const cb = c(0.9, 0.1, 0.1);
    const cs = c(0.2, 0.2, 0.2);
    expect(blendPixel('darkerColor', cb, cs)).toEqual(cs);
    expect(blendPixel('lighterColor', cb, cs)).toEqual(cb);
  });

  it('luminosity(color(cb,cs), cs) は cs に戻る（Color→Luminosity の往復恒等）', () => {
    const cb = c(0.7, 0.2, 0.5);
    const cs = c(0.1, 0.6, 0.9);
    const colored = blendPixel('color', cb, cs);
    const back = blendPixel('luminosity', colored, cs);
    expectRgbClose(back, cs);
  });

  it('hue / saturation は cb の明るさ（Lum）を保つ', () => {
    const cb = c(0.7, 0.2, 0.5);
    const cs = c(0.1, 0.6, 0.9);
    const lum = (x: RgbColor) => 0.3 * x.r + 0.59 * x.g + 0.11 * x.b;

    const hued = blendPixel('hue', cb, cs);
    expect(lum(hued)).toBeCloseTo(lum(cb), 9);

    const saturated = blendPixel('saturation', cb, cs);
    expect(lum(saturated)).toBeCloseTo(lum(cb), 9);
  });
});

describe('getSeparableChannelFn（画素ごとに RgbColor を確保しないホットパス用）', () => {
  it('分離型20種は関数を返し、blendPixel と同じ結果になる（式は1か所を共有）', () => {
    const cb = c(0.65, 0.2, 0.9);
    const cs = c(0.15, 0.75, 0.4);
    for (const id of SEPARABLE_IDS) {
      const fn = getSeparableChannelFn(id);
      expect(fn).not.toBeNull();
      const viaFn = { r: fn!(cb.r, cs.r), g: fn!(cb.g, cs.g), b: fn!(cb.b, cs.b) };
      expectRgbClose(viaFn, blendPixel(id, cb, cs), 12);
    }
  });

  it('非分離型6種は null を返す', () => {
    for (const id of NON_SEPARABLE_IDS) {
      expect(getSeparableChannelFn(id)).toBeNull();
    }
  });
});

describe('blendNonSeparableInto（out に書き込むホットパス用）', () => {
  it('非分離型6種は out に書き込み、blendPixel と同じ結果になる（式は1か所を共有）', () => {
    const cb = c(0.7, 0.2, 0.5);
    const cs = c(0.1, 0.6, 0.9);
    for (const id of NON_SEPARABLE_IDS) {
      const out: RgbColor = { r: -1, g: -1, b: -1 };
      blendNonSeparableInto(id, cb, cs, out);
      expectRgbClose(out, blendPixel(id, cb, cs), 12);
    }
  });

  it('同じ out オブジェクトを使い回しても前回の結果を引きずらない', () => {
    const cb = c(0.9, 0.1, 0.1);
    const cs = c(0.2, 0.2, 0.2);
    const out: RgbColor = { r: 0, g: 0, b: 0 };
    blendNonSeparableInto('darkerColor', cb, cs, out);
    expectRgbClose(out, cs); // darkerColor(cb,cs) はこの入力では cs を選ぶ
    blendNonSeparableInto('lighterColor', cb, cs, out);
    expectRgbClose(out, cb); // 同じ out を再利用しても lighterColor 側の正しい値に上書きされる
  });

  it('分離型の id を渡すと throw する', () => {
    const out: RgbColor = { r: 0, g: 0, b: 0 };
    expect(() =>
      blendNonSeparableInto('multiply', c(0.5, 0.5, 0.5), c(0.5, 0.5, 0.5), out)
    ).toThrow();
  });
});
