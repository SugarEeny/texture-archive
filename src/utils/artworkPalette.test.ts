import { describe, it, expect } from 'vitest';
import { pickArtworkPalette, artworkGradient, type ArtworkHue } from './artworkPalette';

type Rgb = [number, number, number];

/** 色ごとの画素数から RGBA の並びを作る（並び順は結果に効かないので塊のまま並べる） */
function pixels(parts: Array<[Rgb, number, number?]>): Uint8ClampedArray {
  const out: number[] = [];
  for (const [[r, g, b], count, alpha = 255] of parts) {
    for (let i = 0; i < count; i++) out.push(r, g, b, alpha);
  }
  return new Uint8ClampedArray(out);
}

const RED: Rgb = [220, 30, 40];
const BLUE: Rgb = [30, 70, 220];
const GREEN: Rgb = [40, 180, 60];
const CREAM: Rgb = [240, 225, 180];
const BLACK: Rgb = [5, 5, 5];
const WHITE: Rgb = [252, 252, 252];
const GRAY: Rgb = [128, 128, 128];

function hueNear(h: number, target: number, tol = 20) {
  const d = Math.abs(((h - target + 540) % 360) - 180);
  return d <= tol;
}

describe('pickArtworkPalette', () => {
  it('鮮やかな 3 色を、多い順に色相と鮮やかさで返す', () => {
    const p = pickArtworkPalette(
      pixels([
        [RED, 500],
        [BLUE, 300],
        [GREEN, 200]
      ])
    );
    expect(p).toHaveLength(3);
    // OKLCh の色相: 赤 ≈ 27° / 青 ≈ 264° / 緑 ≈ 142°
    expect(hueNear(p[0].h, 27)).toBe(true);
    expect(hueNear(p[1].h, 264)).toBe(true);
    expect(hueNear(p[2].h, 142)).toBe(true);
    expect(p[0].c).toBeGreaterThan(0.1);
  });

  // 実ジャケット（UNDERVEIL）の型: 白黒が大半で、色は生成り 1 つだけ
  it('白黒 + 生成りのジャケットは生成りの 1 色だけ返す（黒・白は数えない）', () => {
    const p = pickArtworkPalette(
      pixels([
        [BLACK, 400],
        [WHITE, 300],
        [CREAM, 300]
      ])
    );
    expect(p).toHaveLength(1);
    expect(hueNear(p[0].h, 90, 15)).toBe(true);
  });

  it('白黒・灰色だけなら空（色が取れない）', () => {
    expect(
      pickArtworkPalette(
        pixels([
          [BLACK, 300],
          [WHITE, 300],
          [GRAY, 400]
        ])
      )
    ).toEqual([]);
  });

  it('透明な画素は数えない', () => {
    expect(
      pickArtworkPalette(
        pixels([
          [RED, 1000, 0],
          [GRAY, 10]
        ])
      )
    ).toEqual([]);
  });

  it('色の付いた画素がごく僅か（3% 未満）なら空。ノイズで色を作らない', () => {
    expect(
      pickArtworkPalette(
        pixels([
          [GRAY, 990],
          [RED, 10]
        ])
      )
    ).toEqual([]);
  });

  it('ほぼ同じ色相は 1 色にまとめる（濃い赤と明るい赤で 2 色にしない）', () => {
    const p = pickArtworkPalette(
      pixels([
        [RED, 500],
        [[240, 80, 80], 500]
      ])
    );
    expect(p).toHaveLength(1);
  });

  it('ごく少ない色（最多の色の 10% 未満）は選ばない', () => {
    const p = pickArtworkPalette(
      pixels([
        [RED, 900],
        [BLUE, 60]
      ])
    );
    expect(p).toHaveLength(1);
  });
});

describe('artworkGradient', () => {
  const three: ArtworkHue[] = [
    { h: 27, c: 0.2 },
    { h: 264, c: 0.2 },
    { h: 142, c: 0.2 }
  ];

  it('135° で 3 色を流し、明るさはテーマごとに固定・鮮やかさは上限で抑える', () => {
    expect(artworkGradient(three, 'dark')).toBe(
      'linear-gradient(135deg in oklch, oklch(0.3 0.08 27) 0%, oklch(0.24 0.08 264) 55%, oklch(0.18 0.08 142) 100%)'
    );
    expect(artworkGradient(three, 'light')).toBe(
      'linear-gradient(135deg in oklch, oklch(0.93 0.05 27) 0%, oklch(0.95 0.05 264) 55%, oklch(0.965 0.05 142) 100%)'
    );
  });

  it('上限より淡い色はそのままの鮮やかさで使う', () => {
    expect(artworkGradient([{ h: 90, c: 0.03 }, ...three.slice(1)], 'light')).toContain(
      'oklch(0.93 0.03 90) 0%'
    );
  });

  it('1 色なら同じ色相のまま鮮やかさを 3 段で落とす', () => {
    expect(artworkGradient([{ h: 90, c: 0.06 }], 'dark')).toBe(
      'linear-gradient(135deg in oklch, oklch(0.3 0.06 90) 0%, oklch(0.24 0.03 90) 55%, oklch(0.18 0.01 90) 100%)'
    );
  });

  it('2 色なら 2 色目の鮮やかさを落として 3 段目にする', () => {
    expect(
      artworkGradient(
        [
          { h: 27, c: 0.2 },
          { h: 264, c: 0.04 }
        ],
        'dark'
      )
    ).toBe(
      'linear-gradient(135deg in oklch, oklch(0.3 0.08 27) 0%, oklch(0.24 0.04 264) 55%, oklch(0.18 0.02 264) 100%)'
    );
  });

  it('色が取れないときは灰色の濃淡だけ', () => {
    expect(artworkGradient([], 'dark')).toBe(
      'linear-gradient(135deg in oklch, oklch(0.3 0 0) 0%, oklch(0.24 0 0) 55%, oklch(0.18 0 0) 100%)'
    );
  });
});
