// @vitest-environment node
import { describe, it, expect } from 'vitest';
import sharp from 'sharp';
import {
  computeThumbColumns,
  buildThumbSprite,
  THUMB_CELL_SIZE,
  type ThumbSpriteSource
} from './psdLayerSprite';

describe('computeThumbColumns', () => {
  it('正方形に近い列数を返す', () => {
    expect(computeThumbColumns(1)).toBe(1);
    expect(computeThumbColumns(4)).toBe(2);
    expect(computeThumbColumns(5)).toBe(3);
    expect(computeThumbColumns(9)).toBe(3);
    expect(computeThumbColumns(10)).toBe(4);
  });
});

function solidSource(id: number, r: number, g: number, b: number): ThumbSpriteSource {
  return { id, straight: Buffer.from([r, g, b, 255]), width: 1, height: 1 };
}

describe('buildThumbSprite', () => {
  it('ノード数に応じたグリッドサイズの WebP を作る', async () => {
    const { webp, columns } = await buildThumbSprite(5, [solidSource(0, 255, 0, 0)]);
    expect(columns).toBe(3);
    const meta = await sharp(webp).metadata();
    // 5個・3列 → 2行。48px セル × 3列 / 2行
    expect(meta.width).toBe(THUMB_CELL_SIZE * 3);
    expect(meta.height).toBe(THUMB_CELL_SIZE * 2);
    expect(meta.format).toBe('webp');
  });

  it('id が無いセルは透明のまま', async () => {
    const { webp } = await buildThumbSprite(2, [solidSource(0, 255, 0, 0)]);
    // id=1 のセル（2列グリッドの (1,0)）は source が無いので透明
    const { data, info } = await sharp(webp).raw().toBuffer({ resolveWithObject: true });
    const x = THUMB_CELL_SIZE + Math.floor(THUMB_CELL_SIZE / 2);
    const y = Math.floor(THUMB_CELL_SIZE / 2);
    const idx = (y * info.width + x) * 4;
    expect(data[idx + 3]).toBe(0);
  });

  it('セル位置は (id % columns, id / columns) で決まる', async () => {
    // 4個・2列: id=0→(0,0), id=1→(1,0), id=2→(0,1), id=3→(1,1)
    const { webp } = await buildThumbSprite(4, [solidSource(3, 0, 0, 255)]);
    const { data, info } = await sharp(webp).raw().toBuffer({ resolveWithObject: true });
    const cx = THUMB_CELL_SIZE + Math.floor(THUMB_CELL_SIZE / 2); // 列1
    const cy = THUMB_CELL_SIZE + Math.floor(THUMB_CELL_SIZE / 2); // 行1
    const idx = (cy * info.width + cx) * 4;
    expect(data[idx]).toBe(0);
    expect(data[idx + 1]).toBe(0);
    expect(data[idx + 2]).toBe(255);
    expect(data[idx + 3]).toBe(255);
  });
});
