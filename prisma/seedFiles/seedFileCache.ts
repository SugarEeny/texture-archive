/**
 * seed の作品ファイルのキャッシュと、置き先へのクローン配置。
 *
 * 作品 1 件ぶんのファイル一式を `<root>/<cacheKey>/` に置く。一時ディレクトリへ作ってから
 * rename するので、途中で止まっても壊れたキャッシュは残らない。配置はクローン
 * （macOS は `cp -c`。Node の copyFile は FICLONE を指定しても実コピーになる）で、
 * ハードリンクは使わない（アプリがファイルを書き換えるとキャッシュまで壊れるため）。
 */
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { logger } from '../../server/helpers/logger';
import { cacheKey, type SeedFileSpec } from './seedFileSpec';
import { VR_CONCURRENCY, isVirtualDesktopStreaming } from './virtualDesktop.mts';

const MOD = 'seedFileCache';
const TMP_PREFIX = '.tmp-';
const STALE_TMP_MS = 60 * 60 * 1000;

/** spec から、dir にファイル一式を作る関数（テストでは軽いダミーを注入する） */
export type GenerateFiles = (spec: SeedFileSpec, dir: string) => Promise<void>;

export function resolveCacheRoot(): string {
  return (
    process.env.SEED_FILES_CACHE_DIR ||
    path.resolve(__dirname, '../../node_modules/.cache/ta-seed-files')
  );
}

/** SEED_FILES_CONCURRENCY → Virtual Desktop で映している間は VR_CONCURRENCY → CPU 数 − 2 の順 */
export function defaultConcurrency(isStreaming: () => boolean = isVirtualDesktopStreaming): number {
  const fromEnv = Number.parseInt(process.env.SEED_FILES_CONCURRENCY ?? '', 10);
  if (Number.isInteger(fromEnv) && fromEnv >= 1) return fromEnv;
  if (isStreaming()) return VR_CONCURRENCY;
  return Math.max(1, os.cpus().length - 2);
}

async function exists(p: string): Promise<boolean> {
  return fs.access(p).then(
    () => true,
    () => false
  );
}

/** キャッシュを返す。無ければ一時ディレクトリに作って rename する */
export async function ensureCached(
  root: string,
  spec: SeedFileSpec,
  generate: GenerateFiles
): Promise<string> {
  const dir = path.join(root, cacheKey(spec));
  if (await exists(dir)) return dir;
  await fs.mkdir(root, { recursive: true });
  const tmp = path.join(
    root,
    `${TMP_PREFIX}${path.basename(dir)}-${randomBytes(4).toString('hex')}`
  );
  await fs.mkdir(tmp);
  try {
    await generate(spec, tmp);
    try {
      await fs.rename(tmp, dir);
    } catch (error) {
      // 別プロセスが先に作り終えていたなら、それを使う
      if (!(await exists(dir))) throw error;
      await fs.rm(tmp, { recursive: true, force: true });
    }
  } catch (error) {
    await fs.rm(tmp, { recursive: true, force: true });
    throw error;
  }
  return dir;
}

/** items を最大 limit 件ずつ並列に処理する */
async function runLimited<T>(items: T[], limit: number, fn: (item: T) => Promise<void>) {
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const item = items[next++];
      await fn(item);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}

export interface EnsureAllResult {
  /** cacheKey → キャッシュのディレクトリ */
  dirs: Map<string, string>;
  /** 生成に失敗した仕様（warn を出して続行する） */
  failed: SeedFileSpec[];
}

/** 全仕様のキャッシュを、同時実行数を制限して用意する。同じキーは 1 度だけ作る */
export async function ensureAllCached(
  root: string,
  specs: SeedFileSpec[],
  generate: GenerateFiles,
  concurrency: number
): Promise<EnsureAllResult> {
  const unique = new Map<string, SeedFileSpec>();
  for (const spec of specs) unique.set(cacheKey(spec), spec);
  const dirs = new Map<string, string>();
  const failed: SeedFileSpec[] = [];
  await runLimited([...unique.entries()], concurrency, async ([key, spec]) => {
    try {
      dirs.set(key, await ensureCached(root, spec, generate));
    } catch (error) {
      logger.warn(MOD, 'ファイルの生成に失敗しました', { title: spec.title, error: String(error) });
      failed.push(spec);
    }
  });
  return { dirs, failed };
}

/** src を dst へクローンする。darwin は `cp -c`、失敗・他 OS は copyFile */
export async function cloneFile(src: string, dst: string): Promise<void> {
  if (process.platform === 'darwin') {
    const ok = await new Promise<boolean>((resolve) => {
      const child = spawn('/bin/cp', ['-c', src, dst], { stdio: 'ignore' });
      child.on('error', () => resolve(false));
      child.on('close', (code) => resolve(code === 0));
    });
    if (ok) return;
  }
  await fs.copyFile(src, dst);
}

/** キャッシュ内の全ファイルを destDir へ配置する（destDir は無ければ作る） */
export async function placeCachedFiles(cacheDir: string, destDir: string): Promise<void> {
  await fs.mkdir(destDir, { recursive: true });
  const entries = await fs.readdir(cacheDir, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    await cloneFile(path.join(cacheDir, entry.name), path.join(destDir, entry.name));
  }
}

/** usedKeys に無いキーのディレクトリを消す。消した件数を返す（古い一時ディレクトリも片付ける） */
export async function pruneCache(root: string, usedKeys: Set<string>): Promise<number> {
  let entries;
  try {
    entries = await fs.readdir(root, { withFileTypes: true });
  } catch {
    return 0;
  }
  let removed = 0;
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const full = path.join(root, entry.name);
    if (entry.name.startsWith(TMP_PREFIX)) {
      const stat = await fs.stat(full).catch(() => null);
      if (stat && Date.now() - stat.mtimeMs > STALE_TMP_MS) {
        await fs.rm(full, { recursive: true, force: true });
      }
      continue;
    }
    if (usedKeys.has(entry.name)) continue;
    await fs.rm(full, { recursive: true, force: true });
    removed++;
  }
  return removed;
}
