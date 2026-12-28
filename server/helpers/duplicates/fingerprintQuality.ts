import {
  AUDIO_UNIQUE_RATIO_MIN,
  DEGENERATE_MAX_BITS,
  DEGENERATE_MIN_BITS
} from './duplicateConstants';

/**
 * 指紋の「情報量」を判定する純粋関数群。
 *
 * 真っ白なページ・無音のトラックは、画像でも音声でも同じ縮退を起こす:
 * ハッシュが特定の値へ潰れ、無関係な作品同士が最高スコアで一致し、
 * 索引のバケットも爆発する。どちらも「情報量が無い指紋は採らない」で防ぐ。
 */

/** hex 文字列に立っているビット数を数える。大文字小文字は区別しない */
export function popcountHex(hex: string): number {
  let bits = 0;
  for (let i = 0; i < hex.length; i++) {
    let nibble = parseInt(hex[i], 16);
    while (nibble) {
      bits += nibble & 1;
      nibble >>>= 1;
    }
  }
  return bits;
}

/** 縮退判定の結果。3 種別（画像・動画・音声）で同じ形を使う */
export interface DegeneracyVerdict {
  degenerate: boolean;
  /** degenerate が true のときだけ意味を持つ。ログと画面表示に使う */
  reason: string;
}

const NOT_DEGENERATE: DegeneracyVerdict = { degenerate: false, reason: '' };

/**
 * 画像・動画の dHash64 が情報量を持つかを判定する。
 *
 * 真っ白／真っ黒なページは隣接列の輝度差が出ないため全ビット 0（または全ビット 1）へ潰れる。
 * こうしたハッシュを索引に載せると、無関係な作品同士が完全一致し、
 * そのバケットだけで候補ペアが爆発する。
 */
export function isDegenerateImageHash(hash: string): DegeneracyVerdict {
  const bits = popcountHex(hash);
  if (bits <= DEGENERATE_MIN_BITS) {
    return { degenerate: true, reason: `立っているビットが少なすぎる (${bits})` };
  }
  if (bits >= DEGENERATE_MAX_BITS) {
    return { degenerate: true, reason: `立っているビットが多すぎる (${bits})` };
  }
  return NOT_DEGENERATE;
}

/**
 * 音声のサブ指紋列のうち、値が何割ユニークかを返す。空なら 0。
 *
 * Chromaprint は 0.1245 秒ごとに 32bit の語を出す。音が動いていれば語もばらけるが、
 * 無音・単調音では全語が同じ値に潰れる。この比率がその見分けになる。
 */
export function audioUniqueRatio(words: readonly number[]): number {
  if (words.length === 0) return 0;
  return new Set(words).size / words.length;
}

/**
 * 音声トラックの指紋が情報量を持つかを判定する。
 *
 * 無音トラック同士は BER（不一致ビット率）が 0% になり「完全一致」と判定されるため、
 * BER のしきい値では防げない。索引に載せる前にここで落とすのが唯一の手当。
 * 音声作品には無音の区切りトラックや環境音のみのトラックが普通に含まれる。
 */
export function isDegenerateAudioTrack(words: readonly number[]): DegeneracyVerdict {
  if (words.length === 0) {
    return { degenerate: true, reason: '指紋が空' };
  }
  const ratio = audioUniqueRatio(words);
  if (ratio < AUDIO_UNIQUE_RATIO_MIN) {
    const pct = (ratio * 100).toFixed(1);
    return { degenerate: true, reason: `サブ指紋のユニーク率が低すぎる (${pct}%)` };
  }
  return NOT_DEGENERATE;
}
