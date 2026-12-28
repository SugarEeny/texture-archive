// @vitest-environment node
import { describe, it, expect } from 'vitest';
import sharp from 'sharp';
import { isBmp, toSharpInput } from './bmpToPng';
import { makeBmp24 } from '../test/fixtures/bmpFixtures';

describe('isBmp', () => {
  it('先頭が BM なら true、それ以外・短すぎるバッファは false', () => {
    expect(isBmp(Buffer.from('BMxx'))).toBe(true);
    expect(isBmp(Buffer.from('PNG'))).toBe(false);
    expect(isBmp(Buffer.from('B'))).toBe(false);
  });
});

describe('toSharpInput', () => {
  it('BMP は PNG にして返す（sharp で寸法が読める）', async () => {
    const input = makeBmp24(20, 10);
    const out = await toSharpInput(input);
    const meta = await sharp(out).metadata();
    expect(meta.format).toBe('png');
    expect(meta.width).toBe(20);
    expect(meta.height).toBe(10);
  });

  it('BMP 以外は同じバッファをそのまま返す', async () => {
    const png = await sharp({
      create: { width: 4, height: 4, channels: 3, background: { r: 0, g: 0, b: 0 } }
    })
      .png()
      .toBuffer();
    expect(await toSharpInput(png)).toBe(png);
  });

  it('壊れた BMP（先頭だけ BM）は変換に失敗し元のバッファを返す', async () => {
    const broken = Buffer.from('BMxxxxxxxx');
    expect(await toSharpInput(broken)).toBe(broken);
  });
});
