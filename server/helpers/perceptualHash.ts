import { type Sharp } from 'sharp';
import { openSharp } from './openSharp';

// 1 バイト中の 1 ビット数を返す
function popcount(n: number): number {
  let x = n;
  let count = 0;
  while (x) {
    count += x & 1;
    x >>>= 1;
  }
  return count;
}

// (width+1) × height の輝度 raw から、隣接列の差分をビット化して hex 文字列にする
function bitsToHex(raw: Buffer, width: number, height: number): string {
  const byteCount = (width * height) / 8;
  const result = new Uint8Array(byteCount);

  for (let row = 0; row < height; row++) {
    for (let col = 0; col < width; col++) {
      const left = raw[row * (width + 1) + col];
      const right = raw[row * (width + 1) + col + 1];
      if (left > right) {
        const bitIndex = row * width + col;
        const byteIdx = Math.floor(bitIndex / 8);
        const bitOffset = 7 - (bitIndex % 8); // MSB ファースト
        result[byteIdx] |= 1 << bitOffset;
      }
    }
  }

  return Array.from(result)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

// sharp インスタンスから width × height の dHash を計算する。
// 呼び出し側は clone() 済みのインスタンスを渡すこと（パイプラインは 1 回しか実行できない）
async function dHashFrom(img: Sharp, width: number, height: number): Promise<string> {
  const raw = await img
    .resize(width + 1, height, { fit: 'fill' })
    .greyscale()
    .raw()
    .toBuffer();
  return bitsToHex(raw, width, height);
}

/**
 * 画像 Buffer から 64-bit dHash を計算する。
 * @returns 16 桁 hex 文字列（小文字）
 */
export async function computeDHash64(buffer: Buffer): Promise<string> {
  return dHashFrom(openSharp(buffer), 8, 8);
}

/**
 * 画像 Buffer から 256-bit dHash を計算する。
 * @returns 64 桁 hex 文字列（小文字）
 */
export async function computeDHash256(buffer: Buffer): Promise<string> {
  return dHashFrom(openSharp(buffer), 16, 16);
}

/**
 * 64-bit と 256-bit の dHash をまとめて計算する。
 *
 * computeDHash64 と computeDHash256 を続けて呼ぶと **同じ画像を 2 回フルデコードする**。
 * dHash のコストはほぼ 100% がデコード側（8×8 / 16×16 への縮小自体は誤差）なので、
 * sharp インスタンスを clone で共有すると 1 回のデコードで両方を得られる。
 * 実測 42.7ms → 23.4ms / 枚（2508×3541 の JPEG 30 枚・平均 2.7MB）。
 *
 * 両方が要る場合は必ずこちらを使うこと。
 */
export async function computeDHashPair(
  buffer: Buffer
): Promise<{ hash64: string; hash256: string }> {
  const img = openSharp(buffer);
  const [hash64, hash256] = await Promise.all([
    dHashFrom(img.clone(), 8, 8),
    dHashFrom(img.clone(), 16, 16)
  ]);
  return { hash64, hash256 };
}

/**
 * 同じ長さの hex 文字列同士のハミング距離を返す。
 * 大文字小文字は区別しない。
 * @throws 引数の長さが一致しない場合
 */
export function hammingDistanceHex(a: string, b: string): number {
  if (a.length !== b.length) {
    throw new Error(`hammingDistanceHex: length mismatch (${a.length} !== ${b.length})`);
  }
  const al = a.toLowerCase();
  const bl = b.toLowerCase();
  let distance = 0;
  for (let i = 0; i < al.length; i += 2) {
    const ba = parseInt(al.substring(i, i + 2), 16);
    const bb = parseInt(bl.substring(i, i + 2), 16);
    distance += popcount(ba ^ bb);
  }
  return distance;
}
