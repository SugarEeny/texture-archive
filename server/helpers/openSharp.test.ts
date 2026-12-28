// @vitest-environment node
import { describe, it, expect } from 'vitest';
import sharp from 'sharp';
import { openSharp, MAX_INPUT_PIXELS } from './openSharp';

const makePng = (size: number): Promise<Buffer> =>
  sharp({ create: { width: size, height: size, channels: 3, background: { r: 1, g: 2, b: 3 } } })
    .png()
    .toBuffer();

describe('openSharp', () => {
  it('既定の上限は sharp の既定値と同じ', () => {
    expect(MAX_INPUT_PIXELS).toBe(268_402_689);
  });

  it('上限以内の画像は読める', async () => {
    const meta = await openSharp(await makePng(4)).metadata();
    expect(meta.width).toBe(4);
  });

  it('呼び出し側の options で上限を下げると、超える画像は拒否される', async () => {
    const png = await makePng(10);
    await expect(openSharp(png, { limitInputPixels: 50 }).toBuffer()).rejects.toThrow();
  });

  it('options は既存の指定（failOn など）と併用できる', async () => {
    const meta = await openSharp(await makePng(2), { failOn: 'none' }).metadata();
    expect(meta.height).toBe(2);
  });
});
