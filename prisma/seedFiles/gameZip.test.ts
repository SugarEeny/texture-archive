import { describe, expect, it } from 'vitest';
import { validateFileExtensions } from '../../server/helpers/finalizeValidation';
import { buildGameZip } from './gameZip';

const input = { title: 'テストゲーム', sizeBytes: 600_000, seed: 'game-1' };

describe('buildGameZip', () => {
  it('同じ入力なら同じバイト列', async () => {
    const [a, b] = await Promise.all([buildGameZip(input), buildGameZip(input)]);
    expect(a.equals(b)).toBe(true);
  });

  it('seed が違えば中身が変わる', async () => {
    const other = await buildGameZip({ ...input, seed: 'game-2' });
    expect(other.equals(await buildGameZip(input))).toBe(false);
  });

  it('大きさがおおむね sizeBytes', async () => {
    const zip = await buildGameZip(input);
    expect(zip.length).toBeGreaterThan(input.sizeBytes * 0.95);
    expect(zip.length).toBeLessThan(input.sizeBytes * 1.05);
  });

  it('zip の署名で始まり readme.txt を含む', async () => {
    const zip = await buildGameZip(input);
    expect(zip.subarray(0, 4).toString('hex')).toBe('504b0304');
    expect(zip.includes(Buffer.from('readme.txt'))).toBe(true);
  });

  it('files 形式の拡張子検査を通る', () => {
    expect(validateFileExtensions(['seed-game.zip'], 'files')).toBeNull();
  });
});
