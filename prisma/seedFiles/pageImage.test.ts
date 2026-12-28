// @vitest-environment node
import { describe, it, expect, afterAll } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import sharp from 'sharp';
import { renderPageImage } from './pageImage';
import { writeCbz } from './cbzWriter';
import { computeDHash256, hammingDistanceHex } from '../../server/helpers/perceptualHash';
import { countCbzImagePages, listCbzImageNames } from '../../server/helpers/cbzReader';

const base = { title: '放課後の秘密', total: 20, formatLabel: 'cbz', seed: '放課後の秘密' };
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-seed-cbz-'));
afterAll(() => fs.rmSync(tmpDir, { recursive: true, force: true }));

describe('renderPageImage', () => {
  it('1000×1414 の JPEG を返す', async () => {
    const meta = await sharp(await renderPageImage({ ...base, page: 1 })).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(['jpeg', 1000, 1414]);
  });

  it('同じ入力なら同じ dHash', async () => {
    const a = await computeDHash256(await renderPageImage({ ...base, page: 3 }));
    const b = await computeDHash256(await renderPageImage({ ...base, page: 3 }));
    expect(a).toBe(b);
  });

  it('作品が違えば dHash256 の距離が候補閾値 80 を超える', async () => {
    for (let page = 1; page <= 10; page++) {
      const a = await computeDHash256(await renderPageImage({ ...base, page }));
      const b = await computeDHash256(
        await renderPageImage({ ...base, title: '別の作品', seed: '別の作品', page })
      );
      expect(hammingDistanceHex(a, b)).toBeGreaterThan(80);
    }
  });

  it('同じ作品でもページが違えば距離が閾値を超える', async () => {
    const a = await computeDHash256(await renderPageImage({ ...base, page: 1 }));
    const b = await computeDHash256(await renderPageImage({ ...base, page: 2 }));
    expect(hammingDistanceHex(a, b)).toBeGreaterThan(80);
  });

  it('variantMark 付きは親との距離が小さい', async () => {
    for (let page = 1; page <= 5; page++) {
      const parent = await computeDHash256(await renderPageImage({ ...base, page }));
      const variant = await computeDHash256(
        await renderPageImage({ ...base, page, variantMark: '差分' })
      );
      expect(hammingDistanceHex(parent, variant)).toBeLessThanOrEqual(30);
    }
  });

  it('日本語・記号・長い題名でも描ける', async () => {
    const title = '「A & B」<特別版> "完全" 収録' + 'あ'.repeat(50);
    const buf = await renderPageImage({ ...base, title, page: 1, variantMark: '差分 & <印>' });
    expect((await sharp(buf).metadata()).width).toBe(1000);
  });
});

describe('writeCbz', () => {
  it('書いた cbz のページ数と並びが生成順と一致し、一時ファイルが残らない', async () => {
    const entries = await Promise.all(
      [1, 2, 3, 10, 11].map(async (p) => ({
        name: `p${String(p).padStart(3, '0')}.jpg`,
        data: await renderPageImage({ ...base, page: p })
      }))
    );
    const dest = path.join(tmpDir, 'sub', 'content.cbz');
    await writeCbz(dest, entries);
    expect(await countCbzImagePages(dest)).toBe(5);
    expect(await listCbzImageNames(dest)).toEqual(entries.map((e) => e.name));
    expect(fs.readdirSync(path.dirname(dest))).toEqual(['content.cbz']);
  });
});
