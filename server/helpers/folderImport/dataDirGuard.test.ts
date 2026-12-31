// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as os from 'os';
import path from 'path';
import type { PrismaClient } from '../prismaClient';
import { createDataDirGuard } from './dataDirGuard';

let dataDir: string;
let other: string;
beforeEach(() => {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ta-data-guard-')));
  dataDir = path.join(base, 'data');
  other = path.join(base, 'other');
  fs.mkdirSync(path.join(dataDir, 'contents', '12'), { recursive: true });
  fs.mkdirSync(path.join(other, 'sub'), { recursive: true });
});
afterEach(() => fs.rmSync(path.dirname(dataDir), { recursive: true, force: true }));

const guardWith = (paths: string[]) =>
  createDataDirGuard(
    { content: { findMany: async () => paths.map((p) => ({ path: p })) } } as never as PrismaClient,
    dataDir
  );

// 別の名前でつないだ場所は再現できないので、同じ実体のフォルダ（dev と inode）を渡して確かめる
describe('createDataDirGuard', () => {
  it('データの置き場所・その直下・作品のフォルダは、どこから見ても中とみなす', async () => {
    const guard = await guardWith(['contents/12']);
    for (const dir of ['', 'contents', 'contents/12']) {
      const absolute = path.join(dataDir, dir);
      expect(await guard.isInsideData(absolute, absolute)).toBe(true);
    }
  });

  it('途中のフォルダがデータの置き場所なら、その中も止める', async () => {
    const guard = await guardWith([]);
    const inside = path.join(dataDir, 'contents', '12');
    expect(await guard.isInsideData(inside, path.dirname(dataDir))).toBe(true);
  });

  it('関係の無いフォルダは止めない', async () => {
    const guard = await guardWith(['contents/12', 'contents/999']);
    expect(await guard.isInsideData(path.join(other, 'sub'), other)).toBe(false);
  });
});
