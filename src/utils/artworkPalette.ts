/**
 * ジャケットの画素から背景のグラデーションを作る（design_system §1.6.1）。
 *
 * 取るのは色相と鮮やかさだけ。明るさはテーマごとに固定するので、どんなジャケットでも
 * 文字のコントラストは一定の範囲に収まる（幕を敷かずに済む）。
 */

/** OKLCh の色相（度）と鮮やかさ（chroma） */
export interface ArtworkHue {
  h: number;
  c: number;
}

const BINS = 24; // 15° ずつ
const MIN_ALPHA = 128;
const MIN_L = 0.2; // これより暗い画素は黒扱い
const MAX_L = 0.97; // これより明るい画素は白扱い
const MIN_CHROMA = 0.03; // これより淡い画素は灰色扱い
const MIN_CHROMATIC_SHARE = 0.03; // 色の付いた画素がこれ未満なら色は取らない
const MIN_SHARE_OF_TOP = 0.1; // 最多の色に対してこれ未満の色は選ばない
const MAX_HUES = 3;

function toLinear(v: number): number {
  const s = v / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

/** sRGB → OKLab（Björn Ottosson の式） */
function oklab(r8: number, g8: number, b8: number): [number, number, number] {
  const r = toLinear(r8);
  const g = toLinear(g8);
  const b = toLinear(b8);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s
  ];
}

interface Bin {
  n: number;
  sin: number;
  cos: number;
  c: number;
}

function binPixels(data: Uint8ClampedArray): { bins: Bin[]; opaque: number; chromatic: number } {
  const bins: Bin[] = Array.from({ length: BINS }, () => ({ n: 0, sin: 0, cos: 0, c: 0 }));
  let opaque = 0;
  let chromatic = 0;
  for (let i = 0; i + 3 < data.length; i += 4) {
    if (data[i + 3] < MIN_ALPHA) continue;
    opaque++;
    const [L, a, b] = oklab(data[i], data[i + 1], data[i + 2]);
    const c = Math.hypot(a, b);
    if (L < MIN_L || L > MAX_L || c < MIN_CHROMA) continue;
    chromatic++;
    const rad = Math.atan2(b, a);
    const deg = ((rad * 180) / Math.PI + 360) % 360;
    const bin = bins[Math.floor(deg / (360 / BINS)) % BINS];
    bin.n++;
    bin.sin += Math.sin(rad);
    bin.cos += Math.cos(rad);
    bin.c += c;
  }
  return { bins, opaque, chromatic };
}

/** 中心の bin と両隣を足し合わせた塊（ほぼ同じ色相を 1 色にまとめる） */
function windowAt(bins: Bin[], center: number): Bin {
  const sum: Bin = { n: 0, sin: 0, cos: 0, c: 0 };
  for (let d = -1; d <= 1; d++) {
    const b = bins[(center + d + BINS) % BINS];
    sum.n += b.n;
    sum.sin += b.sin;
    sum.cos += b.cos;
    sum.c += b.c;
  }
  return sum;
}

/** 目立つ色を多い順に最大 3 つ。黒・白・灰色・透明は数えない。色が取れなければ空 */
export function pickArtworkPalette(data: Uint8ClampedArray): ArtworkHue[] {
  const { bins, opaque, chromatic } = binPixels(data);
  if (opaque === 0 || chromatic / opaque < MIN_CHROMATIC_SHARE) return [];
  const used = new Array<boolean>(BINS).fill(false);
  const out: ArtworkHue[] = [];
  let top = 0;
  while (out.length < MAX_HUES) {
    let best = -1;
    let bestN = 0;
    for (let i = 0; i < BINS; i++) {
      if (used[i]) continue;
      const n = windowAt(bins, i).n;
      if (n > bestN) [best, bestN] = [i, n];
    }
    if (best < 0 || bestN < top * MIN_SHARE_OF_TOP) break;
    if (out.length === 0) top = bestN;
    const w = windowAt(bins, best);
    const h = ((Math.atan2(w.sin, w.cos) * 180) / Math.PI + 360) % 360;
    out.push({ h, c: w.c / w.n });
    // 選んだ色相の ±30° は次の候補にしない（同じ色が 2 度選ばれないように）
    for (let d = -2; d <= 2; d++) used[(best + d + BINS) % BINS] = true;
  }
  return out;
}

/** テーマごとの明るさ（左上 → 右下）と鮮やかさの上限 */
const THEME = {
  dark: { l: [0.3, 0.24, 0.18], maxC: 0.08 },
  light: { l: [0.93, 0.95, 0.965], maxC: 0.05 }
} as const;

const STOPS = [0, 55, 100];

const round = (v: number, digits: number) => Number(v.toFixed(digits));

/** 足りない色は直前の色の鮮やかさを落として埋める（1 色なら 1 → 1/2 → 1/6） */
function threeStops(palette: ArtworkHue[], maxC: number): ArtworkHue[] {
  const capped = palette.slice(0, MAX_HUES).map((p) => ({ h: p.h, c: Math.min(p.c, maxC) }));
  if (capped.length === 0) return [0, 0, 0].map(() => ({ h: 0, c: 0 }));
  if (capped.length === 1) {
    const [p] = capped;
    return [p, { h: p.h, c: p.c / 2 }, { h: p.h, c: p.c / 6 }];
  }
  if (capped.length === 2) return [...capped, { h: capped[1].h, c: capped[1].c / 2 }];
  return capped;
}

/** 135° の 3 色グラデーション（CSS の background-image にそのまま入れる） */
export function artworkGradient(palette: ArtworkHue[], theme: 'light' | 'dark'): string {
  const { l, maxC } = THEME[theme];
  const stops = threeStops(palette, maxC).map(
    (p, i) => `oklch(${l[i]} ${round(p.c, 2)} ${Math.round(p.h)}) ${STOPS[i]}%`
  );
  return `linear-gradient(135deg in oklch, ${stops.join(', ')})`;
}
