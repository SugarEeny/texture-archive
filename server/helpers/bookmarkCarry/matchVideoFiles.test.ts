import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { computeDHash64 } from '../perceptualHash';
import { matchVideoFiles, type VideoNewFile, type VideoOldFile } from './matchVideoFiles';
import type { CarryUnit } from './planBookmarkCarry';

const unit = (name: string, fileIndex = 0): CarryUnit => ({
  filePath: name,
  fileName: null,
  fileIndex,
  page: null
});

/** 種ごとに別の模様になるブロック画像（単色は dHash が縮退するので使えない） */
const art = (seed: number): Promise<Buffer> => {
  const size = 64;
  const raw = Buffer.alloc(size * size * 3);
  let s = seed * 2654435761;
  const cells: number[] = [];
  for (let i = 0; i < 64; i++) {
    s = (s * 1103515245 + 12345) % 2147483648;
    cells.push(s % 256);
  }
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const v = cells[Math.floor(y / 8) * 8 + Math.floor(x / 8)];
      raw.set([v, 255 - v, (v * 3) % 256], (y * size + x) * 3);
    }
  return sharp(raw, { raw: { width: size, height: size, channels: 3 } })
    .png()
    .toBuffer();
};

/** 動画 = 位置（ミリ秒）→ 絵の種。尺に比例した位置で抜けば同じ場面が取れることを表す */
const SCENES = [1, 2, 3, 4, 5];
const sceneAt = (ms: number, len: number) => SCENES[Math.min(4, Math.floor((ms / len) * 5))];

describe('matchVideoFiles', () => {
  const oldLen = 10000;
  const points = async () =>
    Promise.all(
      SCENES.map(async (seed, i) => ({
        posMs: i * 2000 + 1000,
        hash: await computeDHash64(await art(seed))
      }))
    );
  const oldFile = async (name: string): Promise<VideoOldFile> => ({
    unit: unit(name),
    length: oldLen,
    points: await points()
  });
  const newFile = (name: string, length: number, idx: number): VideoNewFile => ({
    unit: unit(name, idx),
    absPath: name,
    length
  });
  /** 新ファイルは同じ場面の動画。抜いた位置を記録する */
  const extractor =
    (calls: [string, number][], sameScenes: Set<string>) => async (p: string, ms: number) => {
      calls.push([p, ms]);
      const len = p === 'b.mp4' ? 20000 : 9500;
      return art(sameScenes.has(p) ? sceneAt(ms, len) : 99);
    };

  it('尺に比例した位置でフレームを抜いて、同じ動画へ当てる', async () => {
    const calls: [string, number][] = [];
    const res = await matchVideoFiles(
      [await oldFile('a.mp4')],
      [newFile('b.mp4', 10000, 1)],
      async (p, ms) => {
        calls.push([p, ms]);
        return art(sceneAt(ms, 10000));
      }
    );
    expect(res.get('f:a.mp4')?.filePath).toBe('b.mp4');
    expect(calls.map(([, ms]) => ms)).toEqual([1000, 3000, 5000, 7000, 9000]);
  });

  it('新しい尺が倍なら抜く位置も倍になる（候補にはならない）', async () => {
    const calls: [string, number][] = [];
    const res = await matchVideoFiles(
      [await oldFile('a.mp4')],
      [newFile('b.mp4', 20000, 1)],
      extractor(calls, new Set(['b.mp4']))
    );
    expect(res.size).toBe(0);
    expect(calls).toEqual([]);
  });

  it('尺の差が 10% 以内の新ファイルだけを候補にして、別の絵は当てない', async () => {
    const calls: [string, number][] = [];
    const res = await matchVideoFiles(
      [await oldFile('a.mp4')],
      [newFile('near.mp4', 9500, 1), newFile('long.mp4', 15000, 2)],
      async (p, ms) => {
        calls.push([p, ms]);
        return art(99);
      }
    );
    expect(res.size).toBe(0);
    expect(new Set(calls.map(([p]) => p))).toEqual(new Set(['near.mp4']));
    // 9500 に比例: 1000 * 0.95 = 950
    expect(calls[0][1]).toBe(950);
  });

  it('新しいファイルが 2 つ当たるときは不成立', async () => {
    const res = await matchVideoFiles(
      [await oldFile('a.mp4')],
      [newFile('b.mp4', 10000, 1), newFile('c.mp4', 10000, 2)],
      async (_p, ms) => art(sceneAt(ms, 10000))
    );
    expect(res.size).toBe(0);
  });

  it('旧 2 つが同じ新 1 つを取り合うときは両方不成立', async () => {
    const res = await matchVideoFiles(
      [await oldFile('a.mp4'), await oldFile('a2.mp4')],
      [newFile('b.mp4', 10000, 1)],
      async (_p, ms) => art(sceneAt(ms, 10000))
    );
    expect(res.size).toBe(0);
  });

  it('フレームを抜けない（例外）新ファイルは当たらない', async () => {
    const res = await matchVideoFiles(
      [await oldFile('a.mp4')],
      [newFile('b.mp4', 10000, 1)],
      async () => {
        throw new Error('broken');
      }
    );
    expect(res.size).toBe(0);
  });
});
