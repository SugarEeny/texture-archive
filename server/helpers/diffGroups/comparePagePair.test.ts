// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { DIFF_BLOCK_SIZE, DIFF_WORK_SIZE } from './diffGroupConstants';
import { comparePagePair, isDiffPair } from './comparePagePair';

/** size × size のグレースケール raw を値 v で埋める */
function solid(size: number, v: number): Uint8Array {
  return new Uint8Array(size * size).fill(v);
}

/** base のコピーに (x, y)〜(x+w, y+h) の矩形だけ値 v を書く（base は変更しない） */
function withRect(
  base: Uint8Array,
  size: number,
  x: number,
  y: number,
  w: number,
  h: number,
  v: number
): Uint8Array {
  const out = Uint8Array.from(base);
  for (let row = y; row < y + h; row++) {
    for (let col = x; col < x + w; col++) {
      out[row * size + col] = v;
    }
  }
  return out;
}

/** 指定ブロック (blockRow, blockCol) の先頭から count 画素だけ値 v を書く */
function fillBlockPixels(
  arr: Uint8Array,
  size: number,
  blockRow: number,
  blockCol: number,
  count: number,
  v: number
): void {
  const startY = blockRow * DIFF_BLOCK_SIZE;
  const startX = blockCol * DIFF_BLOCK_SIZE;
  let remaining = count;
  for (let dy = 0; dy < DIFF_BLOCK_SIZE && remaining > 0; dy++) {
    for (let dx = 0; dx < DIFF_BLOCK_SIZE && remaining > 0; dx++) {
      arr[(startY + dy) * size + (startX + dx)] = v;
      remaining--;
    }
  }
}

const BLOCKS_PER_SIDE = DIFF_WORK_SIZE / DIFF_BLOCK_SIZE; // 12
const BLOCK_COUNT = BLOCKS_PER_SIDE * BLOCKS_PER_SIDE; // 144
const TOTAL_PIXELS = DIFF_WORK_SIZE * DIFF_WORK_SIZE; // 36864

describe('comparePagePair', () => {
  it('全同一画像 → 変化なし・無傷ブロック 100%', () => {
    const a = solid(DIFF_WORK_SIZE, 100);
    const b = solid(DIFF_WORK_SIZE, 100);
    const m = comparePagePair(a, b, DIFF_WORK_SIZE);
    expect(m.changedRatio).toBe(0);
    expect(m.untouchedBlockRatio).toBe(1);
    expect(isDiffPair(m)).toBe(true);
  });

  it('全面ノイズ（全画素が τ 超で違う）→ 変化率 1.0・無傷ブロック 0', () => {
    const a = solid(DIFF_WORK_SIZE, 0);
    const b = solid(DIFF_WORK_SIZE, 255);
    const m = comparePagePair(a, b, DIFF_WORK_SIZE);
    expect(m.changedRatio).toBe(1);
    expect(m.untouchedBlockRatio).toBe(0);
    expect(isDiffPair(m)).toBe(false);
  });

  it('右下の 1 ブロック（16×16）だけ全画素変化 → 143/144 が無傷', () => {
    const a = solid(DIFF_WORK_SIZE, 100);
    const b = fillFullBlock(Uint8Array.from(a), BLOCKS_PER_SIDE - 1, BLOCKS_PER_SIDE - 1, 200);
    const m = comparePagePair(a, b, DIFF_WORK_SIZE);
    expect(m.changedRatio).toBeCloseTo(256 / TOTAL_PIXELS, 10);
    expect(m.untouchedBlockRatio).toBeCloseTo(143 / 144, 10);
    expect(isDiffPair(m)).toBe(true);
  });

  it('差が τ ちょうど（32）は変化に数えない', () => {
    const size = DIFF_BLOCK_SIZE;
    const a = solid(size, 100);
    const b = withRect(a, size, 0, 0, 1, 1, 132); // diff = 32
    const m = comparePagePair(a, b, size);
    expect(m.changedRatio).toBe(0);
  });

  it('差が τ を 1 超えた（33）は変化に数える', () => {
    const size = DIFF_BLOCK_SIZE;
    const a = solid(size, 100);
    const b = withRect(a, size, 0, 0, 1, 1, 133); // diff = 33
    const m = comparePagePair(a, b, size);
    expect(m.changedRatio).toBeCloseTo(1 / (size * size), 10);
  });

  describe('4象限（changedRatio と untouchedBlockRatio は独立に効く）', () => {
    it('変化率 0.35 以内・無傷 0.40 以上 → true', () => {
      // 14 ブロックを丸ごと変化、残り 130 ブロックは無傷
      const a = solid(DIFF_WORK_SIZE, 100);
      const b = Uint8Array.from(a);
      for (let i = 0; i < 14; i++) fillFullBlock(b, blockRow(i), blockCol(i), 200);
      const m = comparePagePair(a, b, DIFF_WORK_SIZE);
      expect(m.changedRatio).toBeCloseTo(3584 / TOTAL_PIXELS, 10); // ≈ 0.097
      expect(m.untouchedBlockRatio).toBeCloseTo(130 / BLOCK_COUNT, 10); // ≈ 0.903
      expect(isDiffPair(m)).toBe(true);
    });

    it('変化率は基準内（≈0.30）でも無傷が基準未満（≈0.30）→ false', () => {
      // 42 ブロックを丸ごと変化 + 59 ブロックを「無傷の境界を僅かに超える」6 画素だけ変化
      // （6/256 ≈ 2.34% ≥ DIFF_BLOCK_UNTOUCHED_MAX_RATIO なので「touched」扱い）
      // + 43 ブロックは完全無傷
      const a = solid(DIFF_WORK_SIZE, 100);
      const b = Uint8Array.from(a);
      let i = 0;
      for (; i < 42; i++) fillFullBlock(b, blockRow(i), blockCol(i), 200);
      for (let k = 0; k < 59; k++, i++) {
        fillBlockPixels(b, DIFF_WORK_SIZE, blockRow(i), blockCol(i), 6, 200);
      }
      const m = comparePagePair(a, b, DIFF_WORK_SIZE);
      expect(m.changedRatio).toBeCloseTo(11106 / TOTAL_PIXELS, 10); // ≈ 0.301（基準 0.35 以内）
      expect(m.untouchedBlockRatio).toBeCloseTo(43 / BLOCK_COUNT, 10); // ≈ 0.299（基準 0.40 未満）
      expect(isDiffPair(m)).toBe(false);
    });

    it('無傷は基準以上（≈0.60）でも変化率が基準超（≈0.40）→ false', () => {
      // 58 ブロックを丸ごと変化、残り 86 ブロックは無傷
      const a = solid(DIFF_WORK_SIZE, 100);
      const b = Uint8Array.from(a);
      for (let i = 0; i < 58; i++) fillFullBlock(b, blockRow(i), blockCol(i), 200);
      const m = comparePagePair(a, b, DIFF_WORK_SIZE);
      expect(m.changedRatio).toBeCloseTo(14848 / TOTAL_PIXELS, 10); // ≈ 0.403（基準 0.35 超）
      expect(m.untouchedBlockRatio).toBeCloseTo(86 / BLOCK_COUNT, 10); // ≈ 0.597（基準 0.40 以上）
      expect(isDiffPair(m)).toBe(false);
    });

    it('変化率・無傷ともに基準を外れる → false', () => {
      // 134 ブロックを丸ごと変化、残り 10 ブロックだけ無傷
      const a = solid(DIFF_WORK_SIZE, 100);
      const b = Uint8Array.from(a);
      for (let i = 0; i < 134; i++) fillFullBlock(b, blockRow(i), blockCol(i), 200);
      const m = comparePagePair(a, b, DIFF_WORK_SIZE);
      expect(m.changedRatio).toBeGreaterThan(0.35);
      expect(m.untouchedBlockRatio).toBeLessThan(0.4);
      expect(isDiffPair(m)).toBe(false);
    });
  });

  it('長さが a と b で一致しないと throw', () => {
    const a = solid(DIFF_WORK_SIZE, 0);
    const b = new Uint8Array(100);
    expect(() => comparePagePair(a, b, DIFF_WORK_SIZE)).toThrow();
  });

  it('長さが size*size でないと throw', () => {
    const a = new Uint8Array(50);
    const b = new Uint8Array(50);
    expect(() => comparePagePair(a, b, DIFF_WORK_SIZE)).toThrow();
  });

  it('size 引数を省略すると DIFF_WORK_SIZE(192) として扱う', () => {
    const a = solid(DIFF_WORK_SIZE, 100);
    const b = solid(DIFF_WORK_SIZE, 100);
    expect(() => comparePagePair(a, b)).not.toThrow();
    expect(comparePagePair(a, b).changedRatio).toBe(0);

    const wrongSize = new Uint8Array(100);
    expect(() => comparePagePair(wrongSize, wrongSize)).toThrow();
  });
});

// ブロック添字 i（0..143）を行・列へ変換する（DIFF_WORK_SIZE=192 / DIFF_BLOCK_SIZE=16 の 12×12 グリッド）
function blockRow(i: number): number {
  return Math.floor(i / BLOCKS_PER_SIDE);
}
function blockCol(i: number): number {
  return i % BLOCKS_PER_SIDE;
}

/** 指定ブロックを丸ごと値 v にする（引数の配列を直接書き換えて返す） */
function fillFullBlock(
  arr: Uint8Array,
  blockRow_: number,
  blockCol_: number,
  v: number
): Uint8Array {
  fillBlockPixels(arr, DIFF_WORK_SIZE, blockRow_, blockCol_, DIFF_BLOCK_SIZE * DIFF_BLOCK_SIZE, v);
  return arr;
}
