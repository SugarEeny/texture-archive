// スクロール座標の符号を扱う唯一の場所。
//
// writing-mode: vertical-rl の横スクロールコンテナは RTL 方向で、scrollLeft が
// 0 〜 -(scrollWidth - clientWidth) の負値になる（Chrome 85+ / Safari / Firefox）。
// この符号を各所で個別に扱うと必ず取り違えるため、「読み進み量（reading position）＝
// 常に 0..max の正値で、読み進むほど増える」という抽象に一度だけ変換し、
// フック側は scrollLeft / scrollTop に直接触れない契約とする。

import type { DocumentWritingMode } from './domPageProbe';

/** RTL コンテナの scrollLeft 座標系。現行ブラウザは全て 'negative' だが実行時に検出する */
export type RtlScrollModel = 'negative' | 'default' | 'reverse';

export type ReadingAxis =
  | { kind: 'block-y' } // 横書き: 縦スクロール
  | { kind: 'inline-x-rtl'; model: RtlScrollModel }; // 縦書き: 横スクロール（RTL）

/** スクロールコンテナの生の実測値（nativePos は負値になり得る） */
export interface NativeBox {
  /** scrollTop または scrollLeft の生値 */
  nativePos: number;
  /** scrollHeight または scrollWidth */
  scrollExtent: number;
  /** clientHeight または clientWidth */
  clientExtent: number;
}

/** 読み進み方向に正規化したスクロール状態 */
export interface ReadingBox {
  /** 読み進み量。常に 0..max（読み進むほど増える） */
  pos: number;
  /** 読み進み量の最大値 = scrollExtent - clientExtent（負にならない） */
  max: number;
  clientExtent: number;
  scrollExtent: number;
}

/** deltaMode=1（行単位）の 1 行を px に換算する係数 */
const WHEEL_LINE_PX = 16;
/** deltaMode=2（ページ単位）の 1 ページ分。行が途切れないよう表示領域より少し小さく取る */
const WHEEL_PAGE_RATIO = 0.9;

const clamp = (v: number, min: number, max: number): number => Math.max(min, Math.min(v, max));

const maxOf = (box: NativeBox): number => Math.max(0, box.scrollExtent - box.clientExtent);

export function readingAxisOf(mode: DocumentWritingMode, model: RtlScrollModel): ReadingAxis {
  return mode === 'horizontal' ? { kind: 'block-y' } : { kind: 'inline-x-rtl', model };
}

/** ネイティブ座標 → 読み進み量 */
export function toReadingBox(box: NativeBox, axis: ReadingAxis): ReadingBox {
  const max = maxOf(box);
  const raw =
    axis.kind === 'block-y' || axis.model === 'reverse'
      ? box.nativePos
      : axis.model === 'negative'
        ? -box.nativePos
        : max - box.nativePos;
  return { pos: clamp(raw, 0, max), max, clientExtent: box.clientExtent, scrollExtent: box.scrollExtent };
}

/** 読み進み量 → ネイティブ座標（el.scrollTop / el.scrollLeft に代入する値） */
export function toNativePos(reading: number, box: NativeBox, axis: ReadingAxis): number {
  const max = maxOf(box);
  const pos = clamp(reading, 0, max);
  if (axis.kind === 'block-y' || axis.model === 'reverse') return pos;
  return axis.model === 'negative' ? -pos : max - pos;
}

/**
 * 要素の矩形から「コンテンツ先頭からの読み進み距離」を求める。
 * 基準は最初に読む辺（横書き=上端 / 縦書き=右端）で、画面上の位置にスクロール量を足す。
 */
export function readingDistanceFromRects(
  rect: { top: number; right: number },
  containerRect: { top: number; right: number },
  readingPos: number,
  axis: ReadingAxis
): number {
  return axis.kind === 'block-y'
    ? rect.top - containerRect.top + readingPos
    : containerRect.right - rect.right + readingPos;
}

/**
 * ホイールの delta を読み進み量の差分（px）へ変換する。縦書きの横スクロール専用。
 * ホイール下（deltaY > 0）が読み進む向き（ページ送りの規約と一致）。
 * トラックパッドの deltaX は vertical-rl では意味が反転するため符号を反転する。
 */
export function wheelToReadingDelta(
  e: { deltaX: number; deltaY: number; deltaMode: number },
  viewportExtent: number
): number {
  const raw = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : -e.deltaX;
  if (e.deltaMode === 1) return raw * WHEEL_LINE_PX;
  if (e.deltaMode === 2) return raw * viewportExtent * WHEEL_PAGE_RATIO;
  return raw;
}
