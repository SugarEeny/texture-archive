// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import {
  createVideoClipCache as createRaw,
  type ClipRunner,
  type ClipStatus,
  type ClipInspector
} from './clipCache';
import type { Fmp4Index } from './fmp4Index';

/** 検査を通る目次（ダミーの mp4 は断片ではないので readFmp4Index は使わない） */
const goodIndex = (): Fmp4Index => ({
  init: { offset: 0, size: 10 },
  parts: [{ offset: 10, size: 5, startSec: 0 }],
  periodSec: 1,
  mime: 'avc1.640028, mp4a.40.2',
  hasBFrames: false
});
const okInspect: ClipInspector = async () => goodIndex();

/** 既存テスト用: 既定で検査を通す */
const createVideoClipCache = (o: Parameters<typeof createRaw>[0]) =>
  createRaw({ inspect: okInspect, ...o });

async function waitUntil(fn: () => boolean | Promise<boolean>, timeoutMs = 2000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await fn()) return;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error('timeout waiting for condition');
}

let dataDir: string;

beforeEach(() => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'clip-cache-test-'));
});

afterEach(() => {
  fs.rmSync(dataDir, { recursive: true, force: true });
});

/** ffmpeg を起動せず、即座にダミーファイルを書く runner */
function fakeSuccessRunner(size = 10): ClipRunner {
  return vi.fn(async (_args, outPath) => {
    await fs.promises.writeFile(outPath, Buffer.alloc(size, 1));
  });
}

function fakeFailRunner(): ClipRunner {
  return vi.fn(async () => {
    throw new Error('fake ffmpeg failure');
  });
}

const req = (fileName: string) => ({
  fileName,
  buildArgs: (tmpOutPath: string) => ['-y', '-i', 'in.mp4', tmpOutPath],
  windowSec: 10
});

/** status が 'pending' から遷移するまで request() を叩き続ける */
async function waitForSettled(
  requestFn: () => Promise<{ status: ClipStatus }>,
  timeoutMs = 2000
): Promise<ClipStatus> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const res = await requestFn();
    if (res.status !== 'pending') return res.status;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw new Error('timeout waiting for settle');
}

describe('createVideoClipCache', () => {
  it('runner を注入するので実 ffmpeg を起動しない（初回 pending → 完了後 ready）', async () => {
    const runner = fakeSuccessRunner();
    const cache = createVideoClipCache({ dataDir, runner });

    const first = await cache.request(req('a.mp4'));
    expect(first.status).toBe('pending');

    await waitUntil(async () => (await cache.resolvePath('a.mp4')) !== null);

    const second = await cache.request(req('a.mp4'));
    expect(second.status).toBe('ready');
    expect(runner).toHaveBeenCalledTimes(1);
    expect(await cache.resolvePath('a.mp4')).toBe(path.join(dataDir, '.cache', 'clip', 'a.mp4'));
  });

  it('生成中の二度目の request は起動を増やさない（同じ結果を待つ）', async () => {
    let resolveRunner!: () => void;
    const runner: ClipRunner = vi.fn(
      (_args, outPath) =>
        new Promise<void>((resolve) => {
          resolveRunner = () => {
            fs.writeFileSync(outPath, 'x');
            resolve();
          };
        })
    );
    const cache = createVideoClipCache({ dataDir, runner });

    const [r1, r2] = await Promise.all([cache.request(req('b.mp4')), cache.request(req('b.mp4'))]);
    expect(r1.status).toBe('pending');
    expect(r2.status).toBe('pending');
    expect(runner).toHaveBeenCalledTimes(1);

    resolveRunner();
    await waitUntil(async () => (await cache.resolvePath('b.mp4')) !== null);
    const r3 = await cache.request(req('b.mp4'));
    expect(r3.status).toBe('ready');
  });

  it('同時生成は1本まで。埋まっていれば新規は起動せず pending を返す', async () => {
    let resolveFirst!: () => void;
    const runner: ClipRunner = vi.fn(
      (_args, outPath) =>
        new Promise<void>((resolve) => {
          resolveFirst = () => {
            fs.writeFileSync(outPath, 'x');
            resolve();
          };
        })
    );
    const cache = createVideoClipCache({ dataDir, runner });

    const first = await cache.request(req('c1.mp4'));
    expect(first.status).toBe('pending');
    const other = await cache.request(req('c2.mp4'));
    expect(other.status).toBe('pending');
    // c2 はまだ起動されていない（枠が埋まっているため）
    expect(runner).toHaveBeenCalledTimes(1);

    resolveFirst();
    // c1.mp4 が見えた時点ではまだ生成の処理（rename の後の enforceLimit）が終わらず、枠が埋まって
    // いることがある。生成の処理が丸ごと終わる（inFlight から抜ける）まで待つ
    await waitUntil(() => cache.listActiveNames().length === 0);
    // 枠が空いたので次のポーリングで c2 が起動する
    await cache.request(req('c2.mp4'));
    expect(runner).toHaveBeenCalledTimes(2);
  });

  it('失敗すると failed を返し、.tmp を残さない', async () => {
    const runner = fakeFailRunner();
    const cache = createVideoClipCache({ dataDir, runner });

    await cache.request(req('d.mp4'));
    const status = await waitForSettled(() => cache.request(req('d.mp4')));
    expect(status).toBe('failed');

    const cacheDir = path.join(dataDir, '.cache', 'clip');
    const files = fs.existsSync(cacheDir) ? fs.readdirSync(cacheDir) : [];
    expect(files.some((f) => f.endsWith('.tmp'))).toBe(false);
    expect(files.includes('d.mp4')).toBe(false);
  });

  // GPU の変換は装置や形式の都合で落ちうる。落ちたら CPU の引数で同じクリップを作り直す
  it('失敗したら fallbackBuildArgs で作り直して ready になる', async () => {
    const runner: ClipRunner = vi.fn(async (args, outPath) => {
      if (args[0] === 'hw') throw new Error('fake gpu failure');
      await fs.promises.writeFile(outPath, Buffer.alloc(10, 1));
    });
    const cache = createVideoClipCache({ dataDir, runner });
    const withFallback = {
      ...req('f.mp4'),
      buildArgs: (tmp: string) => ['hw', tmp],
      fallbackBuildArgs: (tmp: string) => ['sw', tmp]
    };

    await cache.request(withFallback);
    expect(await waitForSettled(() => cache.request(withFallback))).toBe('ready');
    expect(runner).toHaveBeenCalledTimes(2);
    expect(vi.mocked(runner).mock.calls[1][0][0]).toBe('sw');
  });

  it('作り直しも失敗したら failed', async () => {
    const runner = fakeFailRunner();
    const cache = createVideoClipCache({ dataDir, runner });
    const withFallback = { ...req('g.mp4'), fallbackBuildArgs: (tmp: string) => ['sw', tmp] };

    await cache.request(withFallback);
    expect(await waitForSettled(() => cache.request(withFallback))).toBe('failed');
    expect(runner).toHaveBeenCalledTimes(2);
  });

  it('上限を超えたら mtime の古い順に削除する', async () => {
    const cacheDir = path.join(dataDir, '.cache', 'clip');
    fs.mkdirSync(cacheDir, { recursive: true });
    // 生成済みファイルを直接2つ用意し、mtime に差を付ける
    fs.writeFileSync(path.join(cacheDir, 'old.mp4'), Buffer.alloc(10, 1));
    fs.utimesSync(path.join(cacheDir, 'old.mp4'), new Date(1000), new Date(1000));
    fs.writeFileSync(path.join(cacheDir, 'mid.mp4'), Buffer.alloc(10, 1));
    fs.utimesSync(path.join(cacheDir, 'mid.mp4'), new Date(2000), new Date(2000));

    const runner = fakeSuccessRunner(10);
    // 上限 25 バイトに対し old(10)+mid(10)+new(10)=30 は超過するため、最古の old が消える
    const cache = createVideoClipCache({ dataDir, runner, maxBytes: 25 });
    await cache.request(req('new.mp4'));
    // new.mp4 が見えた時点ではまだ古い順の削除（rename の後の enforceLimit）が終わっていないことがある。
    // 生成の処理が丸ごと終わる（inFlight から抜ける）まで待つ
    await waitUntil(() => cache.listActiveNames().length === 0);

    const remaining = fs.readdirSync(cacheDir);
    expect(remaining).not.toContain('old.mp4');
    expect(remaining).toContain('mid.mp4');
    expect(remaining).toContain('new.mp4');
  });

  it('listActiveNames は生成中/待機中のファイル名を返す', async () => {
    let resolveRunner!: () => void;
    const runner: ClipRunner = vi.fn(
      (_args, outPath) =>
        new Promise<void>((resolve) => {
          resolveRunner = () => {
            fs.writeFileSync(outPath, 'x');
            resolve();
          };
        })
    );
    const cache = createVideoClipCache({ dataDir, runner });

    expect(cache.listActiveNames()).toEqual([]);
    await cache.request(req('e.mp4'));
    expect(cache.listActiveNames()).toEqual(['e.mp4']);

    resolveRunner();
    // ファイルが見えても生成の処理はまだ続いていることがある（rename の後の enforceLimit）。
    // ファイルが見えること自体も確かめたうえで、inFlight から抜けるまで待つ
    await waitUntil(async () => (await cache.resolvePath('e.mp4')) !== null);
    await waitUntil(() => cache.listActiveNames().length === 0);
    expect(cache.listActiveNames()).toEqual([]);
  });
});

describe('生成後の検査と目次（.json）', () => {
  const cacheFile = (n: string) => path.join(dataDir, '.cache', 'clip', n);

  it('生成後に目次を <name>.json として書き、readClipIndex で読める', async () => {
    const cache = createVideoClipCache({ dataDir, runner: fakeSuccessRunner() });
    await cache.request(req('i.mp4'));
    await waitUntil(async () => (await cache.resolvePath('i.mp4')) !== null);
    expect(fs.existsSync(cacheFile('i.json'))).toBe(true);
    expect(fs.existsSync(cacheFile('i.json.tmp'))).toBe(false);
    expect(await cache.readClipIndex('i.mp4')).toEqual(goodIndex());
  });

  it('B フレームがあれば失敗扱いで CPU（fallback）へやり直す', async () => {
    const inspect = vi
      .fn<ClipInspector>()
      .mockResolvedValueOnce({ ...goodIndex(), hasBFrames: true })
      .mockResolvedValueOnce(goodIndex());
    const runner = fakeSuccessRunner();
    const cache = createVideoClipCache({ dataDir, runner, inspect });
    await cache.request({
      ...req('b.mp4'),
      fallbackBuildArgs: (t) => ['-y', 'cpu', t]
    });
    expect(await waitForSettled(() => cache.request(req('b.mp4')))).toBe('ready');
    expect(runner).toHaveBeenCalledTimes(2);
    expect(inspect).toHaveBeenCalledTimes(2);
  });

  it('mime が null（H.264 以外）も失敗扱い。CPU でも失敗なら failed で .mp4 / .json を残さない', async () => {
    const inspect: ClipInspector = async () => ({ ...goodIndex(), mime: null });
    const cache = createVideoClipCache({ dataDir, runner: fakeSuccessRunner(), inspect });
    await cache.request({ ...req('h.mp4'), fallbackBuildArgs: (t) => ['-y', 'cpu', t] });
    expect(await waitForSettled(() => cache.request(req('h.mp4')))).toBe('failed');
    const left = fs.readdirSync(path.join(dataDir, '.cache', 'clip'));
    expect(left).toEqual([]);
  });

  it('fallback が無ければ B フレーム検出でそのまま failed', async () => {
    const inspect: ClipInspector = async () => ({ ...goodIndex(), hasBFrames: true });
    const cache = createVideoClipCache({ dataDir, runner: fakeSuccessRunner(), inspect });
    await cache.request(req('n.mp4'));
    expect(await waitForSettled(() => cache.request(req('n.mp4')))).toBe('failed');
  });

  it('.json が無い mp4 は ready と返さず作り直す（旧形式のキャッシュ）', async () => {
    const dir = path.join(dataDir, '.cache', 'clip');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'o.mp4'), Buffer.alloc(5));
    const runner = fakeSuccessRunner();
    const cache = createVideoClipCache({ dataDir, runner });
    expect(await cache.resolvePath('o.mp4')).toBeNull();
    const first = await cache.request(req('o.mp4'));
    expect(first.status).toBe('pending');
    await waitUntil(async () => (await cache.resolvePath('o.mp4')) !== null);
    expect(runner).toHaveBeenCalledTimes(1);
  });

  it('.json が壊れていても未生成扱いで作り直す', async () => {
    const dir = path.join(dataDir, '.cache', 'clip');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'x.mp4'), Buffer.alloc(5));
    fs.writeFileSync(path.join(dir, 'x.json'), '{broken');
    const cache = createVideoClipCache({ dataDir, runner: fakeSuccessRunner() });
    expect(await cache.readClipIndex('x.mp4')).toBeNull();
    expect((await cache.request(req('x.mp4'))).status).toBe('pending');
    await waitUntil(async () => (await cache.readClipIndex('x.mp4')) !== null);
  });

  it('上限超過の LRU 削除では .json も一緒に消える', async () => {
    const cache = createVideoClipCache({ dataDir, runner: fakeSuccessRunner(100), maxBytes: 150 });
    await cache.request(req('l1.mp4'));
    await waitUntil(async () => (await cache.resolvePath('l1.mp4')) !== null);
    await new Promise((r) => setTimeout(r, 20));
    await cache.request(req('l2.mp4'));
    await waitUntil(async () => (await cache.resolvePath('l2.mp4')) !== null);
    await waitUntil(() => !fs.existsSync(cacheFile('l1.mp4')));
    await waitUntil(() => !fs.existsSync(cacheFile('l1.json')));
    expect(fs.existsSync(cacheFile('l2.json'))).toBe(true);
  });
});
