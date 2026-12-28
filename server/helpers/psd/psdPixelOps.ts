/**
 * レイヤー合成器（`psdLayerCompositor.ts`）が使う、事前乗算 RGBA バッファに対する
 * 画素演算。**手順7c でキャンバス全体サイズ固定から、レイヤーの外接矩形（bbox）単位に
 * 変更した**（実物 57MP 級のページで、キャンバス全体サイズの Float32 を葉ごとに
 * 何十枚も同時に持つと数GB規模になり、1回の合成が数秒の同期ブロックになっていた
 * ため）。`RegionRaster`（`left/top/width/height/data`）どうしの重なり部分だけを
 * 走査する。1レイヤーのループは、そのレイヤーの bbox の広さに応じて短くなる
 * （キャンバス全体を毎回舐めない）。
 *
 * - 合成は3つの独立したループ関数に分かれる（`blendOnto` は先頭で1回だけ振り分けて
 *   その1つを呼ぶだけで、ループの中では系統の分岐を持たない。3系統を1つの関数の中で
 *   混ぜると、呼び出しごとに違う形の引数パターンが同じ関数に流れ込み、JIT の型特化が
 *   効きにくくなる実測結果があったため分離した — 手順5の完了報告参照）:
 *   1. `blendNormalOnto` … 事前乗算のまま Porter-Duff の over を計算する専用ループ
 *      （もっとも頻度が高いモードなので `psdBlendModes.ts` を全く呼ばない）
 *   2. `blendSeparableOnto` … `getSeparableChannelFn` で1チャンネル分の数値関数を
 *      ループの外で1回だけ取得し、画素ごとには primitive の in/out で3回呼ぶだけ
 *      （`RgbColor` を一切確保しない）
 *   3. `blendNonSeparableOnto` … `blendNonSeparableInto(id, cb, cs, out)` に、
 *      ループの外で1回だけ確保した3つの scratch（cb/cs/out）を渡し、毎回フィールドを
 *      書き換えるだけで再利用する（新規確保は無い）
 * - 不透明度は、事前乗算バッファの性質（straight 色 × alpha = premultiplied 色）
 *   により、source の r/g/b/a 全部に同じ係数を掛けるだけで適用できる
 *   （unpremultiply→掛ける→repremultiply を経由する必要が無い）。マスクは
 *   `psdLayerCompositor.ts` 側で raster に事前に掛け込んでから渡す（このファイルは
 *   マスクを知らない）
 *
 * ## 葉は straight 8bit のまま持つ（手順7c-3）
 * 手順7c-2の実測で、ピーク RSS の支配的な要因は「合成のために全レイヤー分の
 * 事前乗算 Float32（straight の4倍のバイト数）を同時に持つ」ことだった。
 * 事前乗算への変換は本質的にレイヤーごとに1回しか行われない演算なので、
 * **持つ表現を straight 8bit（decode・縮小直後の値そのもの）のままにして、
 * 合成（blendOnto 相当）のループの中でその場で事前乗算の小数に変換する**
 * ことで、演算回数を増やさずにメモリを4分の1にできる（手順8で保存する
 * `layer-<id>.png` も straight のままなので、再合成のたびに PNG デコード結果を
 * そのまま使えるようにもなる）。
 * - 葉（`StraightRegionRaster`）と、背景・グループの作業バッファ（`RegionRaster`、
 *   事前乗算のまま）の**2種類のソースを扱う**。**型ごとにループ関数を分ける**
 *   （`blendNormalOnto`/`blendSeparableOnto`/`blendNonSeparableOnto` は premultiplied
 *   ソース専用のまま、`blendNormalStraightOnto`/`blendSeparableStraightOnto`/
 *   `blendNonSeparableStraightOnto` を straight ソース専用として追加する）。
 *   ループの中で型を分岐すると、同じ関数が呼び出しごとに違う引数の形（shape）で
 *   呼ばれることになり JIT の型特化が効きにくくなる（手順5の知見と同じ理由）ため、
 *   分岐は呼び出し側（`psdLayerCompositor.ts`）がノードの種類（葉 or 作業バッファ）
 *   を見て1回だけ行う
 * - 画素ごとの実際のブレンド計算（`blendSeparablePixel`/`blendNonSeparablePixel`）は
 *   「事前乗算 alpha 済みの r/g/b/a（es*）」を受け取るだけなので、straight 版と
 *   premultiplied 版で共有する（変わるのは「ソースを読んで es* を作る」部分だけ）
 *
 * ## 0..255 → 0..1 は表引き（手順7c-4）
 * straight ソース専用ループは画素ごとに `/255` を4回行うため、手順7c-3の実測で
 * 合成 T が premultiplied 版より遅くなった（除算のコスト）。`/255` は入力が
 * 0..255 の整数に限られるため、{@link UINT8_TO_UNIT_TABLE}（256要素）を1回だけ
 * 作って引くだけで済む。**表は `Float64Array`**（JS の数値計算は常に float64 なので、
 * `i/255` を都度計算した場合と表を引いた場合とで値が完全に一致する。`Float32Array`
 * だと格納時に丸められ、都度計算との一致が崩れる）
 */
import {
  getSeparableChannelFn,
  blendNonSeparableInto,
  type BlendModeId,
  type RgbColor,
  type SeparableChannelFn
} from './psdBlendModes';

/** 0..255（straight 8bit）→ 0..1 の変換テーブル。手順7c-4のクラス冒頭 JSDoc 参照 */
export const UINT8_TO_UNIT_TABLE: Float64Array = ((): Float64Array => {
  const table = new Float64Array(256);
  for (let i = 0; i < 256; i++) table[i] = i / 255;
  return table;
})();

/** 位置付きの画素バッファ（事前乗算 RGBA Float32、stride=4）。ページ全体の座標系での
 * 左上 `left/top` を持つ（キャンバス全体サイズとは限らない — bbox 単位） */
export interface RegionRaster {
  left: number;
  top: number;
  width: number;
  height: number;
  data: Float32Array;
}

/** `width*height*4` の透明（すべて0）な `RegionRaster` を新規確保する */
export function createRegionRaster(
  left: number,
  top: number,
  width: number,
  height: number
): RegionRaster {
  return {
    left,
    top,
    width,
    height,
    data: new Float32Array(Math.max(0, width) * Math.max(0, height) * 4)
  };
}

/** 位置付きの画素バッファ（straight RGBA、8bit・stride=4、各チャンネル0..255）。
 * ページ全体の座標系での左上 `left/top` を持つ（bbox 単位）。葉の decode・縮小直後の
 * 値そのもの（事前乗算していない）。クラス冒頭 JSDoc「葉は straight 8bit のまま持つ」参照 */
export interface StraightRegionRaster {
  left: number;
  top: number;
  width: number;
  height: number;
  data: Uint8Array;
}

/** straight（`StraightRegionRaster`）を同じ bbox の事前乗算 `RegionRaster` に変換する。
 * クリップ run の土台（他のノードが上に乗る backdrop になる）は事前乗算のまま持つ
 * 必要があるため、葉が土台になる場合だけこの変換を1回払う（`psdLayerCompositor.ts` 参照） */
export function premultiplyRegion(src: StraightRegionRaster): RegionRaster {
  const { left, top, width, height, data: s } = src;
  const data = new Float32Array(width * height * 4);
  const t = UINT8_TO_UNIT_TABLE;
  for (let i = 0; i < data.length; i += 4) {
    const a = t[s[i + 3]];
    data[i] = t[s[i]] * a;
    data[i + 1] = t[s[i + 1]] * a;
    data[i + 2] = t[s[i + 2]] * a;
    data[i + 3] = a;
  }
  return { left, top, width, height, data };
}

/** straight RGBA（stride=4、各チャンネル 0..1）を事前乗算に変換する（in-place） */
export function premultiplyInPlace(buf: Float32Array): void {
  for (let i = 0; i < buf.length; i += 4) {
    const a = buf[i + 3];
    buf[i] *= a;
    buf[i + 1] *= a;
    buf[i + 2] *= a;
  }
}

/** 事前乗算 RGBA を straight に戻す（in-place）。a<=0 の画素は r/g/b を 0 にする（0/0 を避ける） */
export function unpremultiplyInPlace(buf: Float32Array): void {
  for (let i = 0; i < buf.length; i += 4) {
    const a = buf[i + 3];
    if (a > 0) {
      buf[i] /= a;
      buf[i + 1] /= a;
      buf[i + 2] /= a;
    } else {
      buf[i] = 0;
      buf[i + 1] = 0;
      buf[i + 2] = 0;
    }
  }
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * レイヤー不透明度とマスク値（どちらも 0..1）から、source に掛ける実効係数を返す。
 * 事前乗算のまま r/g/b/a 全部にこの係数を掛けると、不透明度・マスクを適用したのと
 * 同じ結果になる（straight 色は変わらず alpha だけ下がるため）
 */
export function effectiveAlphaFactor(opacity: number, maskValue = 1): number {
  return opacity * maskValue;
}

/**
 * 差分転写: `out = clamp(ps + t − s, min, max)`（要素ごと）。
 * ps/t/s は同じ長さの straight 色バッファ（RGB 3ch 想定だが長さは問わない）。
 * `t === s` の画素は `out === ps` になる（呼び出し側の恒等式テスト対象）
 */
export function applyDifferentialTransfer(
  dest: Float32Array,
  ps: Float32Array,
  t: Float32Array,
  s: Float32Array,
  min = 0,
  max = 1
): void {
  for (let i = 0; i < dest.length; i++) {
    dest[i] = Math.min(max, Math.max(min, ps[i] + t[i] - s[i]));
  }
}

export interface BlendOntoOptions {
  /** レイヤー不透明度（0..1、既定 1）。fill opacity 等を合成した最終値を渡す */
  opacity?: number;
}

/** `dest`・`src`（どちらもページ座標系での `left/top` を持つ）の重なり範囲を返す。
 * 重ならなければ null */
/** `left/top/width/height` だけを見る（`RegionRaster`・`StraightRegionRaster` 共通） */
interface BoxLike {
  left: number;
  top: number;
  width: number;
  height: number;
}

function intersectRegion(
  dest: BoxLike,
  src: BoxLike
): { x0: number; y0: number; x1: number; y1: number } | null {
  const x0 = Math.max(dest.left, src.left);
  const y0 = Math.max(dest.top, src.top);
  const x1 = Math.min(dest.left + dest.width, src.left + src.width);
  const y1 = Math.min(dest.top + dest.height, src.top + src.height);
  if (x0 >= x1 || y0 >= y1) return null;
  return { x0, y0, x1, y1 };
}

/** 'normal' 専用の高速パス（事前乗算のまま Porter-Duff の over を計算する。psdBlendModes.ts を呼ばない） */
export function blendNormalOnto(
  dest: RegionRaster,
  src: RegionRaster,
  options?: BlendOntoOptions
): void {
  const region = intersectRegion(dest, src);
  if (!region) return;
  const opacity = options?.opacity ?? 1;
  const { data: d } = dest;
  const { data: s } = src;
  for (let y = region.y0; y < region.y1; y++) {
    const dRow = (y - dest.top) * dest.width;
    const sRow = (y - src.top) * src.width;
    for (let x = region.x0; x < region.x1; x++) {
      const di = (dRow + (x - dest.left)) * 4;
      const si = (sRow + (x - src.left)) * 4;
      const esr = s[si] * opacity;
      const esg = s[si + 1] * opacity;
      const esb = s[si + 2] * opacity;
      const esa = s[si + 3] * opacity;
      const inv = 1 - esa;
      d[di] = esr + d[di] * inv;
      d[di + 1] = esg + d[di + 1] * inv;
      d[di + 2] = esb + d[di + 2] * inv;
      d[di + 3] = esa + d[di + 3] * inv;
    }
  }
}

/**
 * 分離型のホットパス1画素分。channelFn はループの外で {@link getSeparableChannelFn}
 * から1回だけ取得したものを渡す（primitive の in/out なので画素ごとの確保は無い）
 */
function blendSeparablePixel(
  dest: Float32Array,
  di: number,
  esr: number,
  esg: number,
  esb: number,
  esa: number,
  channelFn: SeparableChannelFn
): void {
  const da = dest[di + 3];
  const cbR = da > 0 ? dest[di] / da : 0;
  const cbG = da > 0 ? dest[di + 1] / da : 0;
  const cbB = da > 0 ? dest[di + 2] / da : 0;
  const csR = esa > 0 ? esr / esa : 0;
  const csG = esa > 0 ? esg / esa : 0;
  const csB = esa > 0 ? esb / esa : 0;

  const outAlpha = da + esa - da * esa;
  const wb = da * (1 - esa);
  const ws = esa * (1 - da);
  const wBoth = da * esa;
  dest[di] = wb * cbR + ws * csR + wBoth * channelFn(cbR, csR);
  dest[di + 1] = wb * cbG + ws * csG + wBoth * channelFn(cbG, csG);
  dest[di + 2] = wb * cbB + ws * csB + wBoth * channelFn(cbB, csB);
  dest[di + 3] = outAlpha;
}

/**
 * 非分離型のホットパス1画素分。cb/cs/out は呼び出し側のループの外で1回だけ確保した
 * scratch を渡す（ここでは新規確保しない。フィールドを書き換えて再利用する）
 */
function blendNonSeparablePixel(
  dest: Float32Array,
  di: number,
  esr: number,
  esg: number,
  esb: number,
  esa: number,
  blendModeId: BlendModeId,
  cb: RgbColor,
  cs: RgbColor,
  out: RgbColor
): void {
  const da = dest[di + 3];
  cb.r = da > 0 ? dest[di] / da : 0;
  cb.g = da > 0 ? dest[di + 1] / da : 0;
  cb.b = da > 0 ? dest[di + 2] / da : 0;
  cs.r = esa > 0 ? esr / esa : 0;
  cs.g = esa > 0 ? esg / esa : 0;
  cs.b = esa > 0 ? esb / esa : 0;

  blendNonSeparableInto(blendModeId, cb, cs, out);
  const outAlpha = da + esa - da * esa;
  const wb = da * (1 - esa);
  const ws = esa * (1 - da);
  const wBoth = da * esa;
  dest[di] = wb * cb.r + ws * cs.r + wBoth * out.r;
  dest[di + 1] = wb * cb.g + ws * cs.g + wBoth * out.g;
  dest[di + 2] = wb * cb.b + ws * cs.b + wBoth * out.b;
  dest[di + 3] = outAlpha;
}

/**
 * 分離型専用のループ（ループの中で系統の分岐を持たない）。channelFn はループの外で
 * {@link getSeparableChannelFn} から1回だけ取得したものを渡す
 */
export function blendSeparableOnto(
  dest: RegionRaster,
  src: RegionRaster,
  channelFn: SeparableChannelFn,
  options?: BlendOntoOptions
): void {
  const region = intersectRegion(dest, src);
  if (!region) return;
  const opacity = options?.opacity ?? 1;
  const { data: d } = dest;
  const { data: s } = src;
  for (let y = region.y0; y < region.y1; y++) {
    const dRow = (y - dest.top) * dest.width;
    const sRow = (y - src.top) * src.width;
    for (let x = region.x0; x < region.x1; x++) {
      const di = (dRow + (x - dest.left)) * 4;
      const si = (sRow + (x - src.left)) * 4;
      blendSeparablePixel(
        d,
        di,
        s[si] * opacity,
        s[si + 1] * opacity,
        s[si + 2] * opacity,
        s[si + 3] * opacity,
        channelFn
      );
    }
  }
}

/**
 * 非分離型専用のループ（ループの中で系統の分岐を持たない）。cb/cs/out はループの外で
 * 1回だけ確保し、画素ごとにフィールドを書き換えて再利用する（新規確保は無い）
 */
export function blendNonSeparableOnto(
  dest: RegionRaster,
  src: RegionRaster,
  blendModeId: BlendModeId,
  options?: BlendOntoOptions
): void {
  const region = intersectRegion(dest, src);
  if (!region) return;
  const opacity = options?.opacity ?? 1;
  const { data: d } = dest;
  const { data: s } = src;
  const cb: RgbColor = { r: 0, g: 0, b: 0 };
  const cs: RgbColor = { r: 0, g: 0, b: 0 };
  const out: RgbColor = { r: 0, g: 0, b: 0 };
  for (let y = region.y0; y < region.y1; y++) {
    const dRow = (y - dest.top) * dest.width;
    const sRow = (y - src.top) * src.width;
    for (let x = region.x0; x < region.x1; x++) {
      const di = (dRow + (x - dest.left)) * 4;
      const si = (sRow + (x - src.left)) * 4;
      blendNonSeparablePixel(
        d,
        di,
        s[si] * opacity,
        s[si + 1] * opacity,
        s[si + 2] * opacity,
        s[si + 3] * opacity,
        blendModeId,
        cb,
        cs,
        out
      );
    }
  }
}

/**
 * `src` を `dest`（これまでの合成結果）へ blendModeId で合成し、`dest.data` に
 * 書き込む（in-place。次のレイヤーの backdrop として使い回す想定）。`dest`/`src` は
 * それぞれ独立した bbox（`left/top/width/height`）を持ってよい — 重ならない部分は
 * 触らない。**先頭で1回だけ振り分けて3つの独立したループ関数
 * （{@link blendNormalOnto} / {@link blendSeparableOnto} / {@link blendNonSeparableOnto}）
 * の1つに委譲するだけで、それ自身はループを持たない**。`src` は常に事前乗算
 * （背景・グループの作業バッファ）。葉（straight）を合成する場合は {@link blendStraightOnto}
 * を使う（クラス冒頭 JSDoc「葉は straight 8bit のまま持つ」参照）
 */
export function blendOnto(
  dest: RegionRaster,
  src: RegionRaster,
  blendModeId: BlendModeId,
  options?: BlendOntoOptions
): void {
  if (blendModeId === 'normal') {
    blendNormalOnto(dest, src, options);
    return;
  }
  const channelFn = getSeparableChannelFn(blendModeId);
  if (channelFn) {
    blendSeparableOnto(dest, src, channelFn, options);
    return;
  }
  blendNonSeparableOnto(dest, src, blendModeId, options);
}

/** 'normal' 専用の高速パス（straight ソース版）。{@link blendNormalOnto} と同じ Porter-Duff
 * の over を、ソースを straight（0..255）のまま読んでその場で事前乗算の小数に変換して計算する */
export function blendNormalStraightOnto(
  dest: RegionRaster,
  src: StraightRegionRaster,
  options?: BlendOntoOptions
): void {
  const region = intersectRegion(dest, src);
  if (!region) return;
  const opacity = options?.opacity ?? 1;
  const { data: d } = dest;
  const { data: s } = src;
  const t = UINT8_TO_UNIT_TABLE;
  for (let y = region.y0; y < region.y1; y++) {
    const dRow = (y - dest.top) * dest.width;
    const sRow = (y - src.top) * src.width;
    for (let x = region.x0; x < region.x1; x++) {
      const di = (dRow + (x - dest.left)) * 4;
      const si = (sRow + (x - src.left)) * 4;
      const sa = t[s[si + 3]];
      const esr = t[s[si]] * sa * opacity;
      const esg = t[s[si + 1]] * sa * opacity;
      const esb = t[s[si + 2]] * sa * opacity;
      const esa = sa * opacity;
      const inv = 1 - esa;
      d[di] = esr + d[di] * inv;
      d[di + 1] = esg + d[di + 1] * inv;
      d[di + 2] = esb + d[di + 2] * inv;
      d[di + 3] = esa + d[di + 3] * inv;
    }
  }
}

/** 分離型専用のループ（straight ソース版）。画素ごとの実計算は premultiplied 版と同じ
 * {@link blendSeparablePixel} を共有する（変わるのは es* を作る部分だけ） */
export function blendSeparableStraightOnto(
  dest: RegionRaster,
  src: StraightRegionRaster,
  channelFn: SeparableChannelFn,
  options?: BlendOntoOptions
): void {
  const region = intersectRegion(dest, src);
  if (!region) return;
  const opacity = options?.opacity ?? 1;
  const { data: d } = dest;
  const { data: s } = src;
  const t = UINT8_TO_UNIT_TABLE;
  for (let y = region.y0; y < region.y1; y++) {
    const dRow = (y - dest.top) * dest.width;
    const sRow = (y - src.top) * src.width;
    for (let x = region.x0; x < region.x1; x++) {
      const di = (dRow + (x - dest.left)) * 4;
      const si = (sRow + (x - src.left)) * 4;
      const sa = t[s[si + 3]];
      blendSeparablePixel(
        d,
        di,
        t[s[si]] * sa * opacity,
        t[s[si + 1]] * sa * opacity,
        t[s[si + 2]] * sa * opacity,
        sa * opacity,
        channelFn
      );
    }
  }
}

/** 非分離型専用のループ（straight ソース版）。cb/cs/out はループの外で1回だけ確保し、
 * 画素ごとの実計算は premultiplied 版と同じ {@link blendNonSeparablePixel} を共有する */
export function blendNonSeparableStraightOnto(
  dest: RegionRaster,
  src: StraightRegionRaster,
  blendModeId: BlendModeId,
  options?: BlendOntoOptions
): void {
  const region = intersectRegion(dest, src);
  if (!region) return;
  const opacity = options?.opacity ?? 1;
  const { data: d } = dest;
  const { data: s } = src;
  const t = UINT8_TO_UNIT_TABLE;
  const cb: RgbColor = { r: 0, g: 0, b: 0 };
  const cs: RgbColor = { r: 0, g: 0, b: 0 };
  const out: RgbColor = { r: 0, g: 0, b: 0 };
  for (let y = region.y0; y < region.y1; y++) {
    const dRow = (y - dest.top) * dest.width;
    const sRow = (y - src.top) * src.width;
    for (let x = region.x0; x < region.x1; x++) {
      const di = (dRow + (x - dest.left)) * 4;
      const si = (sRow + (x - src.left)) * 4;
      const sa = t[s[si + 3]];
      blendNonSeparablePixel(
        d,
        di,
        t[s[si]] * sa * opacity,
        t[s[si + 1]] * sa * opacity,
        t[s[si + 2]] * sa * opacity,
        sa * opacity,
        blendModeId,
        cb,
        cs,
        out
      );
    }
  }
}

/** {@link blendOnto} の straight ソース版（葉を合成するときに使う）。振り分けも
 * 1回だけで、ループの中で系統の分岐を持たないのは premultiplied 版と同じ */
export function blendStraightOnto(
  dest: RegionRaster,
  src: StraightRegionRaster,
  blendModeId: BlendModeId,
  options?: BlendOntoOptions
): void {
  if (blendModeId === 'normal') {
    blendNormalStraightOnto(dest, src, options);
    return;
  }
  const channelFn = getSeparableChannelFn(blendModeId);
  if (channelFn) {
    blendSeparableStraightOnto(dest, src, channelFn, options);
    return;
  }
  blendNonSeparableStraightOnto(dest, src, blendModeId, options);
}
