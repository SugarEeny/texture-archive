/**
 * seed の作品ファイル生成で使う決定的な乱数。
 *
 * 生成物はキャッシュのキー（仕様の JSON のハッシュ）と中身が一致している前提なので、
 * 同じ文字列からは実行のたびに同じ列が出ないといけない。Math.random は使わない。
 * 文字列 → FNV-1a 32 bit → mulberry32。暗号用途ではない。
 */

/** FNV-1a（32 bit）。UTF-16 のコード単位ごとに混ぜる */
export function hashString(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** 0 以上 1 未満を返す乱数列を作る（mulberry32） */
export function createRandom(seed: string): () => number {
  let state = hashString(seed);
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** min 以上 max 以下の整数（両端を含む） */
export function randomInt(random: () => number, min: number, max: number): number {
  return min + Math.floor(random() * (max - min + 1));
}
