// @vitest-environment node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  cloneFile,
  defaultConcurrency,
  ensureCached,
  ensureAllCached,
  placeCachedFiles,
  pruneCache,
  resolveCacheRoot
} from './seedFileCache';
import { buildSeedFileSpec, cacheKey, type SeedFileSpec } from './seedFileSpec';
import { VR_CONCURRENCY } from './virtualDesktop.mts';

let tmp: string;
let root: string;
const spec = (title: string): SeedFileSpec => {
  const s = buildSeedFileSpec({ title, contentTypeId: 'manga', fileCount: 2 });
  if (!s) throw new Error('spec');
  return s;
};
const dummyGenerate = (body = 'data') =>
  vi.fn(async (_s: SeedFileSpec, dir: string) => {
    fs.writeFileSync(path.join(dir, 'content.cbz'), body);
  });

beforeEach(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'seed-cache-'));
  root = path.join(tmp, 'cache');
});
afterEach(() => {
  fs.rmSync(tmp, { recursive: true, force: true });
  vi.unstubAllEnvs();
});

describe('ensureCached', () => {
  it('2 回目は生成関数を呼ばない', async () => {
    const gen = dummyGenerate();
    const a = await ensureCached(root, spec('A'), gen);
    const b = await ensureCached(root, spec('A'), gen);
    expect(gen).toHaveBeenCalledTimes(1);
    expect(b).toBe(a);
    expect(a).toBe(path.join(root, cacheKey(spec('A'))));
    expect(fs.readFileSync(path.join(a, 'content.cbz'), 'utf8')).toBe('data');
  });

  it('生成の途中で例外が出たら一時ディレクトリを残さず、次回は作り直す', async () => {
    const failing = vi.fn(async (_s: SeedFileSpec, dir: string) => {
      fs.writeFileSync(path.join(dir, 'half'), 'x');
      throw new Error('boom');
    });
    await expect(ensureCached(root, spec('A'), failing)).rejects.toThrow('boom');
    expect(fs.readdirSync(root)).toEqual([]);
    const gen = dummyGenerate();
    await ensureCached(root, spec('A'), gen);
    expect(gen).toHaveBeenCalledTimes(1);
  });
});

describe('placeCachedFiles', () => {
  it('配置先を書き換えてもキャッシュは変わらない', async () => {
    const dir = await ensureCached(root, spec('A'), dummyGenerate('original'));
    const dest = path.join(tmp, 'dest');
    await placeCachedFiles(dir, dest);
    const placed = path.join(dest, 'content.cbz');
    expect(fs.readFileSync(placed, 'utf8')).toBe('original');
    fs.writeFileSync(placed, 'changed');
    expect(fs.readFileSync(path.join(dir, 'content.cbz'), 'utf8')).toBe('original');
  });

  it('cloneFile は既存の置き先を上書きできる', async () => {
    const src = path.join(tmp, 's');
    const dst = path.join(tmp, 'd');
    fs.writeFileSync(src, 'new');
    fs.writeFileSync(dst, 'old');
    await cloneFile(src, dst);
    expect(fs.readFileSync(dst, 'utf8')).toBe('new');
  });
});

describe('ensureAllCached / pruneCache', () => {
  it('同時実行数の上限を守る', async () => {
    let running = 0;
    let max = 0;
    const gen = vi.fn(async (_s: SeedFileSpec, dir: string) => {
      running++;
      max = Math.max(max, running);
      await new Promise((r) => setTimeout(r, 20));
      fs.writeFileSync(path.join(dir, 'f'), 'x');
      running--;
    });
    const specs = ['a', 'b', 'c', 'd', 'e', 'f'].map(spec);
    const result = await ensureAllCached(root, specs, gen, 2);
    expect(max).toBe(2);
    expect(result.failed).toEqual([]);
    expect(result.dirs.size).toBe(6);
  });

  it('同じキーの仕様は 1 度しか作らない', async () => {
    const gen = dummyGenerate();
    await ensureAllCached(root, [spec('A'), spec('A')], gen, 4);
    expect(gen).toHaveBeenCalledTimes(1);
  });

  it('失敗した仕様は failed に入り、他は作られる', async () => {
    const gen = vi.fn(async (s: SeedFileSpec, dir: string) => {
      if (s.title === 'bad') throw new Error('x');
      fs.writeFileSync(path.join(dir, 'f'), 'x');
    });
    const result = await ensureAllCached(root, [spec('ok'), spec('bad')], gen, 2);
    expect(result.failed.map((s) => s.title)).toEqual(['bad']);
    expect(result.dirs.size).toBe(1);
  });

  it('掃除は参照されなかったキーだけを消す', async () => {
    await ensureCached(root, spec('keep'), dummyGenerate());
    await ensureCached(root, spec('drop'), dummyGenerate());
    const removed = await pruneCache(root, new Set([cacheKey(spec('keep'))]));
    expect(removed).toBe(1);
    expect(fs.readdirSync(root)).toEqual([cacheKey(spec('keep'))]);
  });
});

describe('設定', () => {
  it('SEED_FILES_CACHE_DIR で場所を上書きできる', () => {
    vi.stubEnv('SEED_FILES_CACHE_DIR', '/x/y');
    expect(resolveCacheRoot()).toBe('/x/y');
  });

  const notStreaming = () => false;
  const streaming = () => true;

  it('同時実行数は CPU 数 - 2（最低 1）で、SEED_FILES_CONCURRENCY で変えられる', () => {
    vi.stubEnv('SEED_FILES_CONCURRENCY', '');
    expect(defaultConcurrency(notStreaming)).toBe(Math.max(1, os.cpus().length - 2));
    vi.stubEnv('SEED_FILES_CONCURRENCY', '3');
    expect(defaultConcurrency(notStreaming)).toBe(3);
    vi.stubEnv('SEED_FILES_CONCURRENCY', 'abc');
    expect(defaultConcurrency(notStreaming)).toBe(Math.max(1, os.cpus().length - 2));
  });

  it('Virtual Desktop で映している間はテストと同じ本数（VR_CONCURRENCY）に絞る', () => {
    vi.stubEnv('SEED_FILES_CONCURRENCY', '');
    expect(VR_CONCURRENCY).toBe(8);
    expect(defaultConcurrency(streaming)).toBe(VR_CONCURRENCY);
  });

  it('映している間も SEED_FILES_CONCURRENCY のほうが優先される', () => {
    vi.stubEnv('SEED_FILES_CONCURRENCY', '3');
    expect(defaultConcurrency(streaming)).toBe(3);
  });
});
