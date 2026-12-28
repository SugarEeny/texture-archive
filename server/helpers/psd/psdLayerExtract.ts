/**
 * psd レイヤーの画素を取り出す（手順7b）。1レイヤーずつ decode → 8bit 化 →
 * マスクの焼き込み → sharp で長辺2048に縮小、を行い、使い終わった画素への参照を
 * 切ってから次のレイヤーへ進む（実物は 57MP × 70 レイヤーあり、原寸の全レイヤーを
 * 同時にメモリへ持たないため）。
 *
 * **画素は `decodeLayerPixels`（`agPsd.ts` が再公開）で decode する**。
 * `layer.rawData`（未 decode の圧縮チャンネル）を消費して `layer.imageData`/
 * `layer.mask.imageData` に書き込み、`rawData` を delete する（ag-psd の実装、
 * 手順6a で実測確認済み）。使い終わったら `layer.imageData = undefined`
 * （`layer.mask` があれば同様）で明示的に参照を切り、decode 済みバッファも
 * GC 対象にする。
 *
 * ## レイヤーのマスクは「焼き込み」、グループのマスクは「そのまま持つ」
 * レイヤー（葉）自身のマスクは、UI から独立にトグルされることが無い
 * （psd 第2段のレイヤーパネルは可視状態だけをトグルする）ため、原寸のうちに
 * straight RGBA の alpha へ焼き込んでしまう。これにより葉ノードは `CompositorMask`
 * を一切持たずに済み、`raster` は自分のバウンディングボックス（縮小後）だけの
 * 小さいバッファでよい。一方グループのマスクは、子の可視状態が変わるたびに
 * 再計算される flatten 結果へ適用する必要があるため焼き込めず、`CompositorMask`
 * として別に持つ（手順6bの設計どおり）。**手順7cでグループのマスクもキャンバス
 * 全体サイズをやめ、マスクの保存範囲を縮小しただけの bbox にした**
 * （`extractGroupMaskRegion` 参照。ページ全体サイズの配列を作らないため軽い）
 *
 * ## 縮尺
 * 長辺2048（{@link EXTRACT_LONG_EDGE}）に固定。ページ（`psd.width`×`psd.height`）
 * から1つの scale を求め、レイヤー・マスクとも同じ scale で縮小する（大きい方が
 * 2048 以下ならそのまま=縮小しない。psd-zoo のように原寸が小さい実物ファイルは
 * これで実際に縮小が起きない — 突き合わせテストが縮小なしの経路を通る理由）。
 * 境界（left/top/right/bottom）は個別に四捨五入する（幅を別に四捨五入すると、
 * 隣接レイヤー間で1px の隙間・重なりが出ることがあるため）
 */
import sharp from 'sharp';
import type { Layer, PixelData } from 'ag-psd';
import { decodeLayerPixels } from './agPsd';
import { to8bitRgba } from './psdComposite';
import type { PsdMaskPlan } from './psdLayerModel';
import type { StraightRegionRaster } from './psdPixelOps';

/** 縮小後の長辺（px） */
export const EXTRACT_LONG_EDGE = 2048;

/**
 * サムネイル用の作業縮尺の長辺（px）。グループのサムネイルを、キャンバス全体
 * サイズ（{@link EXTRACT_LONG_EDGE}）で再合成すると重い（手順7c-1の実測: 65枚の
 * 葉を保持したまま、さらにグループごとに 2048 キャンバスの合成をやり直すと
 * ピーク RSS が数GB級になる）ため、この小さい縮尺の専用ラスタを別に持ち、
 * グループの合成もこの縮尺のキャンバスで行う（64倍近く画素数が少ない）
 */
export const THUMB_WORK_LONG_EDGE = 256;

/** ページの長辺が {@link EXTRACT_LONG_EDGE} 以下ならそのまま（1）、それ以外は縮小率を返す */
export function computePageScale(
  width: number,
  height: number,
  longEdge = EXTRACT_LONG_EDGE
): number {
  const maxDim = Math.max(width, height);
  return maxDim <= longEdge ? 1 : longEdge / maxDim;
}

/** 境界座標を scale して丸めた [left, top, width, height] を返す（幅は right-left の丸め差で求める） */
export function scaleBoundary(
  left: number,
  top: number,
  right: number,
  bottom: number,
  scale: number
): { left: number; top: number; width: number; height: number } {
  const sLeft = Math.round(left * scale);
  const sTop = Math.round(top * scale);
  const width = Math.max(1, Math.round(right * scale) - sLeft);
  const height = Math.max(1, Math.round(bottom * scale) - sTop);
  return { left: sLeft, top: sTop, width, height };
}

/**
 * マスクの保存範囲（`plan.left/top/width/height`、絶対キャンバス座標）を、
 * `ownerLeft/ownerTop` を原点とする座標系（レイヤー自身のバウンディングボックス、
 * またはキャンバス全体）に敷いた 0..1 の配列（`ownerWidth*ownerHeight`）にする。
 * `maskImageData` が無ければ `plan.defaultValue` で埋めるだけになる
 */
export function paintMaskPlanInto(
  plan: PsdMaskPlan,
  maskImageData: PixelData | undefined,
  ownerLeft: number,
  ownerTop: number,
  ownerWidth: number,
  ownerHeight: number
): Float32Array {
  const values = new Float32Array(ownerWidth * ownerHeight).fill(plan.defaultValue);
  if (maskImageData) {
    const straight = to8bitRgba(maskImageData.data);
    const w = maskImageData.width;
    const h = maskImageData.height;
    for (let y = 0; y < h; y++) {
      const oy = plan.top - ownerTop + y;
      if (oy < 0 || oy >= ownerHeight) continue;
      for (let x = 0; x < w; x++) {
        const ox = plan.left - ownerLeft + x;
        if (ox < 0 || ox >= ownerWidth) continue;
        // R=G=B（ag-psd がグレースケールとして展開済み）なので R だけ読む
        values[oy * ownerWidth + ox] = straight[(y * w + x) * 4] / 255;
      }
    }
  }
  if (plan.density < 1) {
    for (let i = 0; i < values.length; i++) values[i] = 1 - plan.density * (1 - values[i]);
  }
  return values;
}

/** straight RGBA（Uint8ClampedArray、stride=4）の alpha にマスク値（0..1）を掛ける（in-place） */
export function bakeMaskIntoStraightAlpha(
  straight: Uint8ClampedArray,
  maskValues: Float32Array
): void {
  for (let p = 0; p < maskValues.length; p++) {
    straight[p * 4 + 3] = Math.round(straight[p * 4 + 3] * maskValues[p]);
  }
}

/**
 * straight RGBA（native 解像度）を sharp で `targetWidth`×`targetHeight` に縮小する。
 * 既にそのサイズなら sharp を呼ばない（psd-zoo のような原寸が小さいファイルで、
 * 縮小なしの経路を保証するため — 恒等リサイズでも sharp のフィルタを経由すると
 * bit-for-bit の一致が保証されない）
 */
export async function resizeStraightRgba(
  straight: Uint8ClampedArray | Buffer,
  nativeWidth: number,
  nativeHeight: number,
  targetWidth: number,
  targetHeight: number
): Promise<Buffer> {
  if (targetWidth === nativeWidth && targetHeight === nativeHeight) {
    return Buffer.from(straight.buffer, straight.byteOffset, straight.byteLength);
  }
  return sharp(Buffer.from(straight.buffer, straight.byteOffset, straight.byteLength), {
    raw: { width: nativeWidth, height: nativeHeight, channels: 4 }
  })
    .resize(targetWidth, targetHeight, { fit: 'fill' })
    .raw()
    .toBuffer();
}

export interface ExtractedLeafRaster {
  /** 縮小後キャンバス内での配置 */
  left: number;
  top: number;
  width: number;
  height: number;
  /** straight RGBA（stride=4）。マスクがあれば alpha に焼き込み済み */
  straight: Buffer;
}

/**
 * レイヤー（葉）1枚分の画素を取り出す。decode → マスク焼き込み → 縮小を行い、
 * 終わったら `layer.imageData`/`layer.mask.imageData` への参照を切る
 * （呼び出し側が同じ `layer` を保持し続けても、decode 済みの画素は GC 対象になる）。
 * 画素が無い（バウンディングボックスが空・imageData 取得失敗）場合は null
 */
export async function extractLeafRaster(
  layer: Layer,
  maskPlan: PsdMaskPlan | null,
  scale: number
): Promise<ExtractedLeafRaster | null> {
  const left = layer.left ?? 0;
  const top = layer.top ?? 0;
  const right = layer.right ?? left;
  const bottom = layer.bottom ?? top;
  const nativeWidth = right - left;
  const nativeHeight = bottom - top;
  if (nativeWidth <= 0 || nativeHeight <= 0) return null;

  decodeLayerPixels(layer, true);
  try {
    const imageData = layer.imageData;
    if (!imageData) return null;
    const straight = to8bitRgba(imageData.data);

    if (maskPlan) {
      const maskValues = paintMaskPlanInto(
        maskPlan,
        layer.mask?.imageData,
        left,
        top,
        nativeWidth,
        nativeHeight
      );
      bakeMaskIntoStraightAlpha(straight, maskValues);
    }

    const target = scaleBoundary(left, top, right, bottom, scale);
    const resized = await resizeStraightRgba(
      straight,
      nativeWidth,
      nativeHeight,
      target.width,
      target.height
    );
    return {
      left: target.left,
      top: target.top,
      width: target.width,
      height: target.height,
      straight: resized
    };
  } finally {
    layer.imageData = undefined;
    if (layer.mask) layer.mask.imageData = undefined;
  }
}

/**
 * straight RGBA（`ExtractedLeafRaster`、縮小後の自分のバウンディングボックス分だけ）を、
 * 同じ bbox の `StraightRegionRaster` に repackage する（`psdLayerCompositor.ts` が
 * 受け取る形。手順7c-3: 葉は事前乗算せず straight のまま合成器に渡す — 合成のループ側
 * （`psdPixelOps.ts` の `blendStraightOnto`）がその場で事前乗算の小数に変換する。
 * 手順7cでキャンバス全体サイズへの配置をやめた — bbox のままにすることで、
 * このレイヤーが実際に描く範囲だけを走査すれば済むようになる）
 */
export function toStraightRegion(extracted: ExtractedLeafRaster): StraightRegionRaster {
  const { left, top, width, height, straight } = extracted;
  return { left, top, width, height, data: straight };
}

/** density を適用した後の defaultValue（マスクの保存範囲外・かつ画素が全く無い場合の値） */
function effectiveDefaultValue(plan: PsdMaskPlan): number {
  return 1 - plan.density * (1 - plan.defaultValue);
}

export interface ExtractedMaskRegion {
  left: number;
  top: number;
  width: number;
  height: number;
  /** 単チャンネル 0..255（Uint8）、`width*height` 個（bbox 内。手順7c-3で Float32(0..1)
   * から変更 — `CompositorMask.values` と同じ表現） */
  values: Uint8Array;
  /** bbox の外側での値（density 適用済み、0..1） */
  outsideValue: number;
}

/**
 * グループのマスクを、bbox（マスクの保存範囲を縮小したもの）付きの 0..255 配列にする。
 * レイヤー（葉）のマスクと違い焼き込めない（子の可視状態が変わるたびに flatten し
 * 直すため）ので、`CompositorMask` として別に持つ（手順6bの設計どおり）。
 * **手順7c でキャンバス全体サイズの確保をやめた**（マスクの保存範囲だけ原寸のまま
 * 切り出し→sharpで縮小→そのまま bbox として返す。ページ全体サイズの配列を
 * 作らないため、グループのマスクが大きくても軽い）
 */
export async function extractGroupMaskRegion(
  layer: Layer,
  maskPlan: PsdMaskPlan,
  scale: number
): Promise<ExtractedMaskRegion> {
  const outsideValue = effectiveDefaultValue(maskPlan);
  const empty: ExtractedMaskRegion = {
    left: 0,
    top: 0,
    width: 0,
    height: 0,
    values: new Uint8Array(0),
    outsideValue
  };
  if (maskPlan.width <= 0 || maskPlan.height <= 0) return empty;

  decodeLayerPixels(layer, true);
  try {
    const maskImageData = layer.mask?.imageData;
    if (!maskImageData) return empty;

    // マスクの保存範囲だけ、原寸のまま 0..1 配列にする（density も適用済み）
    const native = paintMaskPlanInto(
      maskPlan,
      maskImageData,
      maskPlan.left,
      maskPlan.top,
      maskPlan.width,
      maskPlan.height
    );
    const straight = new Uint8ClampedArray(maskPlan.width * maskPlan.height * 4);
    for (let p = 0; p < native.length; p++) {
      const v = Math.round(native[p] * 255);
      straight[p * 4] = v;
      straight[p * 4 + 1] = v;
      straight[p * 4 + 2] = v;
      straight[p * 4 + 3] = 255;
    }

    const target = scaleBoundary(
      maskPlan.left,
      maskPlan.top,
      maskPlan.left + maskPlan.width,
      maskPlan.top + maskPlan.height,
      scale
    );
    const resized = await resizeStraightRgba(
      straight,
      maskPlan.width,
      maskPlan.height,
      target.width,
      target.height
    );

    // resized は straight RGBA（R=G=B のグレースケール展開済み）なので R をそのまま使う
    const values = new Uint8Array(target.width * target.height);
    for (let p = 0; p < values.length; p++) values[p] = resized[p * 4];
    return {
      left: target.left,
      top: target.top,
      width: target.width,
      height: target.height,
      values,
      outsideValue
    };
  } finally {
    layer.imageData = undefined;
    if (layer.mask) layer.mask.imageData = undefined;
  }
}
