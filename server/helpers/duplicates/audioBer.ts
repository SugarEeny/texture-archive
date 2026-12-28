import { AUDIO_MIN_OVERLAP_FRAMES } from './duplicateConstants';

/**
 * Chromaprint の raw 指紋どうしを突き合わせる純粋関数。
 *
 * fpcalc の既定出力 `FINGERPRINT=<base64>` は Chromaprint の圧縮フォーマット
 * （ビットパッキング + デルタ符号化）で、そのままでは 32bit 語列に戻せず
 * BER を計算できない。`-raw` の整数列をそのまま扱う。
 */

/** 32bit 整数に立っているビット数（SWAR）。負値も正しく数えるため符号なしシフトを使う */
function popcount32(x: number): number {
  let v = x - ((x >>> 1) & 0x55555555);
  v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
  v = (v + (v >>> 4)) & 0x0f0f0f0f;
  return Math.imul(v, 0x01010101) >>> 24;
}

/**
 * raw 指紋を DB へ入れる形（Int32 LE）に詰める。
 *
 * Prisma の Bytes は読み書きとも Uint8Array で、Buffer を渡すと型が合わない。
 * さらに `runtime.Bytes = ReturnType<Uint8Array['slice']>` なので **Uint8Array<ArrayBuffer>**
 * まで厳密に一致させる必要がある（既定の Uint8Array は ArrayBufferLike になり弾かれる）。
 * Buffer 固有の writeInt32LE ではなく DataView を使う。
 */
export function packFingerprint(words: readonly number[]): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(words.length * 4);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < words.length; i++) view.setInt32(i * 4, words[i] | 0, true);
  return bytes;
}

/**
 * DB から読んだ Bytes を raw 指紋へ戻す。
 *
 * Prisma の Bytes は **Buffer ではなく Uint8Array** で返るので、Buffer 固有の
 * readInt32LE には頼れない。DataView なら両方扱える（Buffer は Uint8Array の
 * サブクラスなので、こちらを受ければ両方通る）。
 */
export function unpackFingerprint(buf: Uint8Array): number[] {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const words = new Array<number>(buf.byteLength >> 2);
  for (let i = 0; i < words.length; i++) words[i] = view.getInt32(i * 4, true);
  return words;
}

export interface BerResult {
  /** 不一致ビット率 0..1。小さいほど同一音源に近い */
  ber: number;
  /** a を何フレームずらしたときが最良だったか */
  offset: number;
  /** 比較したフレーム数。根拠として画面に出す */
  overlap: number;
}

export interface BestBerOptions {
  maxOffsetFrames: number;
  /** これを下回る重なりでは判定しない（既定 AUDIO_MIN_OVERLAP_FRAMES） */
  minOverlapFrames?: number;
}

/**
 * 2 つの raw 指紋の最小 BER を、時間のずれを吸収しながら求める。
 *
 * ずれを見ないと、先頭が数秒違うだけで別音源と区別できないところまで BER が悪化する
 * （実測: 先頭 2 秒カットで 42.84% → 16 フレームずらすと 2.09%）。
 *
 * @returns 十分な重なりが取れなければ null（判定を諦める）
 */
export function bestBer(
  a: readonly number[],
  b: readonly number[],
  options: BestBerOptions
): BerResult | null {
  if (a.length === 0 || b.length === 0) return null;
  const minOverlap = options.minOverlapFrames ?? AUDIO_MIN_OVERLAP_FRAMES;

  let best: BerResult | null = null;
  for (let offset = -options.maxOffsetFrames; offset <= options.maxOffsetFrames; offset++) {
    // a[i + offset] と b[i] を突き合わせる
    const from = Math.max(0, -offset);
    const to = Math.min(b.length, a.length - offset);
    const overlap = to - from;
    if (overlap < minOverlap) continue;

    let diff = 0;
    for (let i = from; i < to; i++) diff += popcount32(a[i + offset] ^ b[i]);

    const ber = diff / (overlap * 32);
    if (best === null || ber < best.ber) best = { ber, offset, overlap };
  }
  return best;
}
