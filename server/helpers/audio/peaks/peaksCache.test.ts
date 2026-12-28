// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { createPeaksCache, peaksFileName, contentIdOfPeaksName } from './peaksCache';
import type { PeaksRunner } from './peaksRunner';

let dataDir: string;
beforeEach(() => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'peaks-cache-test-'));
});
afterEach(() => {
  fs.rmSync(dataDir, { recursive: true, force: true });
});

async function waitUntil(fn: () => Promise<boolean>, timeoutMs = 2000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await fn()) return;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error('timeout');
}

const okRunner = (size = 10): PeaksRunner =>
  vi.fn(async ({ outPath }) => {
    await fs.promises.writeFile(outPath, Buffer.alloc(size, 1));
  });
const req = (fileName: string) => ({ fileName, args: ['-x'], durationSec: 10 });

describe('peaksFileName / contentIdOfPeaksName', () => {
  it('名前を組み立て、安全な形だけ contentId を返す', () => {
    const n = peaksFileName({ contentId: 7, fileIndex: 1, audioIndex: 2, updatedAtMs: 99 });
    expect(n).toBe('7_1_a2_99.peaks');
    expect(contentIdOfPeaksName(n)).toBe(7);
    for (const bad of ['../x.peaks', '7_1_a2_99.peaks.tmp', 'a/7_1_a2_99.peaks', '7_1_2_99.peaks'])
      expect(contentIdOfPeaksName(bad)).toBeNull();
  });
});

describe('createPeaksCache', () => {
  it('生成して ready になり、.tmp は残らない', async () => {
    const runner = okRunner();
    const cache = createPeaksCache({ dataDir, runner });
    expect((await cache.request(req('1_0_a0_1.peaks'))).status).toBe('pending');
    await waitUntil(async () => (await cache.request(req('1_0_a0_1.peaks'))).status === 'ready');
    expect(runner).toHaveBeenCalledTimes(1);
    expect(await cache.resolvePath('1_0_a0_1.peaks')).toBe(
      path.join(dataDir, '.cache', 'peaks', '1_0_a0_1.peaks')
    );
    const files = await fs.promises.readdir(path.join(dataDir, '.cache', 'peaks'));
    expect(files).toEqual(['1_0_a0_1.peaks']);
  });

  it('同じキーの重複リクエストでも runner は 1 回', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const runner: PeaksRunner = vi.fn(async ({ outPath }) => {
      await gate;
      await fs.promises.writeFile(outPath, 'x');
    });
    const cache = createPeaksCache({ dataDir, runner });
    await cache.request(req('1_0_a0_1.peaks'));
    await cache.request(req('1_0_a0_1.peaks'));
    expect(cache.listActiveNames()).toEqual(['1_0_a0_1.peaks']);
    release();
    await waitUntil(async () => (await cache.request(req('1_0_a0_1.peaks'))).status === 'ready');
    expect(runner).toHaveBeenCalledTimes(1);
  });

  it('同時生成は 1 本。埋まっている間の別キーは起動せず pending', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const runner: PeaksRunner = vi.fn(async ({ outPath }) => {
      await gate;
      await fs.promises.writeFile(outPath, 'x');
    });
    const cache = createPeaksCache({ dataDir, runner });
    await cache.request(req('1_0_a0_1.peaks'));
    expect((await cache.request(req('2_0_a0_1.peaks'))).status).toBe('pending');
    await waitUntil(async () => vi.mocked(runner).mock.calls.length > 0);
    expect(runner).toHaveBeenCalledTimes(1);
    release();
    await waitUntil(async () => cache.listActiveNames().length === 0);
  });

  it('失敗は failed のまま記憶し、再実行しない・.tmp を残さない', async () => {
    const runner: PeaksRunner = vi.fn(async ({ outPath }) => {
      await fs.promises.writeFile(outPath, 'partial');
      throw new Error('boom');
    });
    const cache = createPeaksCache({ dataDir, runner });
    await cache.request(req('1_0_a0_1.peaks'));
    await waitUntil(async () => (await cache.request(req('1_0_a0_1.peaks'))).status === 'failed');
    await cache.request(req('1_0_a0_1.peaks'));
    expect(runner).toHaveBeenCalledTimes(1);
    expect(await fs.promises.readdir(path.join(dataDir, '.cache', 'peaks'))).toEqual([]);
  });

  it('タイムアウトは長さに応じて下限 60 秒以上で runner へ渡す', async () => {
    const runner = okRunner();
    const cache = createPeaksCache({ dataDir, runner });
    await cache.request({ fileName: '1_0_a0_1.peaks', args: [], durationSec: 10 });
    await waitUntil(async () => (await cache.resolvePath('1_0_a0_1.peaks')) !== null);
    expect(vi.mocked(runner).mock.calls[0]![0].timeoutMs).toBe(60_000);
  });

  it('合計が上限を超えたら mtime の古い順に消す', async () => {
    const cache = createPeaksCache({ dataDir, runner: okRunner(100), maxBytes: 250 });
    const names = ['1_0_a0_1.peaks', '2_0_a0_1.peaks', '3_0_a0_1.peaks'];
    for (const n of names) {
      await cache.request(req(n));
      await waitUntil(async () => (await cache.resolvePath(n)) !== null);
      await waitUntil(async () => cache.listActiveNames().length === 0);
      // mtime の順序を確実にする
      await new Promise((r) => setTimeout(r, 15));
    }
    expect(await cache.resolvePath(names[0]!)).toBeNull();
    expect(await cache.resolvePath(names[2]!)).not.toBeNull();
  });
});
