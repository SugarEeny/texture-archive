// @vitest-environment node
import { describe, it, expect } from 'vitest';
import {
  premultiplyInPlace,
  unpremultiplyInPlace,
  lerp,
  effectiveAlphaFactor,
  applyDifferentialTransfer,
  blendOnto,
  blendStraightOnto,
  createRegionRaster,
  premultiplyRegion,
  UINT8_TO_UNIT_TABLE,
  type RegionRaster,
  type StraightRegionRaster
} from './psdPixelOps';

/** 1x1（既定）の RegionRaster を作る（left/top は既定0） */
function region(
  data: number[],
  opts: { left?: number; top?: number; width?: number; height?: number } = {}
): RegionRaster {
  const width = opts.width ?? 1;
  const height = opts.height ?? 1;
  return { left: opts.left ?? 0, top: opts.top ?? 0, width, height, data: new Float32Array(data) };
}

/** 1x1（既定）の StraightRegionRaster を作る（各チャンネル 0..255） */
function straightRegion(
  data: number[],
  opts: { left?: number; top?: number; width?: number; height?: number } = {}
): StraightRegionRaster {
  const width = opts.width ?? 1;
  const height = opts.height ?? 1;
  return { left: opts.left ?? 0, top: opts.top ?? 0, width, height, data: new Uint8Array(data) };
}

describe('premultiplyInPlace / unpremultiplyInPlace', () => {
  it('往復で元の straight 値に戻る（a>0）', () => {
    const straight = new Float32Array([0.8, 0.4, 0.2, 0.5, 1.0, 0.0, 0.0, 1.0]);
    const original = Float32Array.from(straight);
    premultiplyInPlace(straight);
    // 事前乗算後は r/g/b が alpha 倍に縮む
    expect(straight[0]).toBeCloseTo(0.4, 6); // 0.8*0.5
    expect(straight[1]).toBeCloseTo(0.2, 6); // 0.4*0.5
    unpremultiplyInPlace(straight);
    for (let i = 0; i < straight.length; i++) {
      expect(straight[i]).toBeCloseTo(original[i], 6);
    }
  });

  it('a=0 の画素は unpremultiply で r/g/b を 0 にする（0/0 を避ける）', () => {
    const buf = new Float32Array([0.3, 0.6, 0.9, 0]);
    unpremultiplyInPlace(buf);
    expect([buf[0], buf[1], buf[2], buf[3]]).toEqual([0, 0, 0, 0]);
  });
});

describe('lerp', () => {
  it('t=0/1 で端点、t=0.5 で中点になる', () => {
    expect(lerp(2, 10, 0)).toBe(2);
    expect(lerp(2, 10, 1)).toBe(10);
    expect(lerp(2, 10, 0.5)).toBe(6);
  });
});

describe('effectiveAlphaFactor', () => {
  it('opacity × mask（mask 省略時は 1）', () => {
    expect(effectiveAlphaFactor(0.5)).toBe(0.5);
    expect(effectiveAlphaFactor(0.5, 0.4)).toBeCloseTo(0.2, 9);
    expect(effectiveAlphaFactor(1, 0)).toBe(0);
  });
});

describe('applyDifferentialTransfer', () => {
  it('T=S のとき out=PS になる', () => {
    const ps = new Float32Array([0.9, 0.1, 0.4]);
    const t = new Float32Array([0.5, 0.5, 0.5]);
    const s = new Float32Array([0.5, 0.5, 0.5]);
    const dest = new Float32Array(3);
    applyDifferentialTransfer(dest, ps, t, s);
    expect([...dest]).toEqual([...ps]);
  });

  it('ps+t-s を要素ごとに計算し [min,max] にクランプする', () => {
    const ps = new Float32Array([0.9, 0.1]);
    const t = new Float32Array([0.9, 0.9]);
    const s = new Float32Array([0.1, 0.1]);
    const dest = new Float32Array(2);
    applyDifferentialTransfer(dest, ps, t, s);
    // 0.9+0.9-0.1=1.7 → 1 にクランプ、0.1+0.9-0.1=0.9 はそのまま
    // Float32Array の精度（有効桁 ~7桁）に合わせて許容誤差を取る
    expect(dest[0]).toBeCloseTo(1, 6);
    expect(dest[1]).toBeCloseTo(0.9, 6);
  });
});

describe('createRegionRaster', () => {
  it('width*height*4 の透明（すべて0）バッファを left/top 付きで作る', () => {
    const r = createRegionRaster(3, 5, 2, 2);
    expect(r.left).toBe(3);
    expect(r.top).toBe(5);
    expect(r.data.length).toBe(2 * 2 * 4);
    expect([...r.data]).toEqual(new Array(16).fill(0));
  });
});

describe('blendOnto', () => {
  it('normal: 完全不透明な src は dest をそのまま置き換える', () => {
    const dest = region([1, 0, 0, 1]); // 不透明な赤
    const src = region([0, 0, 1, 1]); // 不透明な青
    blendOnto(dest, src, 'normal');
    expect([...dest.data]).toEqual([0, 0, 1, 1]);
  });

  it('normal: 半透明の src は over 合成になる（不透明な背景の上で straight 色が混ざる）', () => {
    const dest = region([1, 0, 0, 1]); // 不透明な赤
    const src = region([0, 0, 1, 1]); // 不透明な青（opacity で半透明にする）
    blendOnto(dest, src, 'normal', { opacity: 0.5 });
    // 事前乗算: esr=0,esg=0,esb=0.5,esa=0.5、inv=0.5
    // r: 0+1*0.5=0.5 / g: 0 / b: 0.5+0*0.5=0.5 / a: 0.5+1*0.5=1（全体としては不透明のまま）
    expect(dest.data[0]).toBeCloseTo(0.5, 6);
    expect(dest.data[1]).toBeCloseTo(0, 6);
    expect(dest.data[2]).toBeCloseTo(0.5, 6);
    expect(dest.data[3]).toBeCloseTo(1, 6);
  });

  it('opacity=0 は dest を変えない', () => {
    const dest = region([0.3, 0.4, 0.5, 0.6]);
    const src = region([0.9, 0.9, 0.9, 0.9]);
    const before = Float32Array.from(dest.data);
    blendOnto(dest, src, 'normal', { opacity: 0 });
    expect([...dest.data]).toEqual([...before]);
  });

  it('multiply: 不透明な同士の合成は multiply(cb,cs) がそのまま色になり、alpha は 1 のまま', () => {
    const dest = region([0.5, 0.5, 0.5, 1]);
    const src = region([0.5, 0.5, 0.5, 1]);
    blendOnto(dest, src, 'multiply');
    expect(dest.data[0]).toBeCloseTo(0.25, 6);
    expect(dest.data[1]).toBeCloseTo(0.25, 6);
    expect(dest.data[2]).toBeCloseTo(0.25, 6);
    expect(dest.data[3]).toBeCloseTo(1, 6);
  });

  it('multiply: 白背景との合成は恒等（multiply(1,cs)=cs）', () => {
    const dest = region([1, 1, 1, 1]); // 不透明な白
    const src = region([0.2, 0.6, 0.9, 1]);
    blendOnto(dest, src, 'multiply');
    expect(dest.data[0]).toBeCloseTo(0.2, 6);
    expect(dest.data[1]).toBeCloseTo(0.6, 6);
    expect(dest.data[2]).toBeCloseTo(0.9, 6);
    expect(dest.data[3]).toBeCloseTo(1, 6);
  });

  it('複数画素（width×height）を正しく走査する', () => {
    const dest = region([1, 0, 0, 1, 0, 1, 0, 1], { width: 2, height: 1 }); // 赤, 緑
    const src = region([0, 0, 1, 1, 0, 0, 1, 1], { width: 2, height: 1 }); // 青, 青
    blendOnto(dest, src, 'normal');
    expect([...dest.data]).toEqual([0, 0, 1, 1, 0, 0, 1, 1]);
  });

  it('luminosity（非分離型）: 赤背景に不透明な青を luminosity 合成すると、赤の色相を保ったまま青の明るさになる', () => {
    const dest = region([1, 0, 0, 1]); // 不透明な赤
    const src = region([0, 0, 1, 1]); // 不透明な青
    blendOnto(dest, src, 'luminosity');
    expect(dest.data[0]).toBeCloseTo(0.36666667, 6);
    expect(dest.data[1]).toBeCloseTo(0, 6);
    expect(dest.data[2]).toBeCloseTo(0, 6);
    expect(dest.data[3]).toBeCloseTo(1, 6);
  });

  describe('bbox（left/top が異なる場合）', () => {
    it('src が dest の一部だけに重なる場合、重なった画素だけ更新する', () => {
      // dest: 3x1（(0,0)-(2,0)）、src: 1x1 が (1,0) に位置する
      const dest = region([1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1], { width: 3, height: 1 }); // 赤×3
      const src = region([0, 0, 1, 1], { left: 1, top: 0 }); // 青、(1,0) にだけ存在
      blendOnto(dest, src, 'normal');
      // (0,0) と (2,0) は赤のまま、(1,0) だけ青に変わる
      expect([...dest.data]).toEqual([1, 0, 0, 1, 0, 0, 1, 1, 1, 0, 0, 1]);
    });

    it('src が dest と全く重ならない場合、dest は変わらない', () => {
      const dest = region([1, 0, 0, 1], { left: 0, top: 0 });
      const src = region([0, 0, 1, 1], { left: 100, top: 100 });
      const before = Float32Array.from(dest.data);
      blendOnto(dest, src, 'normal');
      expect([...dest.data]).toEqual([...before]);
    });

    it('dest 自身も原点以外に配置できる（重なり判定は両者の left/top を見る）', () => {
      const dest = region([1, 0, 0, 1], { left: 5, top: 5 });
      const src = region([0, 0, 1, 1], { left: 5, top: 5 });
      blendOnto(dest, src, 'normal');
      expect([...dest.data]).toEqual([0, 0, 1, 1]);
    });
  });
});

describe('UINT8_TO_UNIT_TABLE（手順7c-4: /255 の表引き）', () => {
  it('256要素で、各インデックス i の値が i/255 と完全に一致する（Float64 なので丸めで崩れない）', () => {
    expect(UINT8_TO_UNIT_TABLE.length).toBe(256);
    for (let i = 0; i < 256; i++) {
      expect(UINT8_TO_UNIT_TABLE[i]).toBe(i / 255);
    }
  });
});

describe('premultiplyRegion', () => {
  it('straight（0..255）を事前乗算 Float32（0..1）に変換する', () => {
    const src = straightRegion([200, 100, 50, 128], { left: 3, top: 5 });
    const result = premultiplyRegion(src);
    expect(result.left).toBe(3);
    expect(result.top).toBe(5);
    const a = 128 / 255;
    expect(result.data[0]).toBeCloseTo((200 / 255) * a, 6);
    expect(result.data[1]).toBeCloseTo((100 / 255) * a, 6);
    expect(result.data[2]).toBeCloseTo((50 / 255) * a, 6);
    expect(result.data[3]).toBeCloseTo(a, 6);
  });
});

describe('blendStraightOnto（葉は straight のまま合成する。手順7c-3）', () => {
  it('normal: 完全不透明な src は dest をそのまま置き換える', () => {
    const dest = region([1, 0, 0, 1]); // 不透明な赤
    const src = straightRegion([0, 0, 255, 255]); // 不透明な青
    blendStraightOnto(dest, src, 'normal');
    expect(dest.data[0]).toBeCloseTo(0, 6);
    expect(dest.data[1]).toBeCloseTo(0, 6);
    expect(dest.data[2]).toBeCloseTo(1, 6);
    expect(dest.data[3]).toBeCloseTo(1, 6);
  });

  it('opacity=0 は dest を変えない', () => {
    const dest = region([0.3, 0.4, 0.5, 0.6]);
    const src = straightRegion([230, 230, 230, 230]);
    const before = Float32Array.from(dest.data);
    blendStraightOnto(dest, src, 'normal', { opacity: 0 });
    expect([...dest.data]).toEqual([...before]);
  });

  it('src が dest の一部だけに重なる場合、重なった画素だけ更新する', () => {
    const dest = region([1, 0, 0, 1, 1, 0, 0, 1, 1, 0, 0, 1], { width: 3, height: 1 }); // 赤×3
    const src = straightRegion([0, 0, 255, 255], { left: 1, top: 0 }); // 青、(1,0) にだけ存在
    blendStraightOnto(dest, src, 'normal');
    expect([...dest.data]).toEqual([1, 0, 0, 1, 0, 0, 1, 1, 1, 0, 0, 1]);
  });

  it.each([
    ['normal', 1] as const,
    ['multiply', 1] as const,
    ['screen', 0.6] as const,
    ['luminosity', 1] as const,
    ['color', 0.7] as const
  ])(
    '%s: straight ソースの結果は「事前乗算してから blendOnto」と一致する（丸め誤差の範囲内）',
    (blendModeId, opacity) => {
      // 8bit で表現可能な色（255刻み）を使う。straight→premultiplied の変換で
      // 端数が出ない値を選び、経路が違っても厳密一致に近い形で比較できるようにする
      const straightSrc = straightRegion([51, 204, 102, 200]); // r,g,b,a
      const destA = region([0.5, 0.2, 0.8, 1]);
      const destB = region([0.5, 0.2, 0.8, 1]);

      blendStraightOnto(destA, straightSrc, blendModeId, { opacity });
      blendOnto(destB, premultiplyRegion(straightSrc), blendModeId, { opacity });

      for (let i = 0; i < 4; i++) {
        expect(destA.data[i]).toBeCloseTo(destB.data[i], 5);
      }
    }
  );
});
