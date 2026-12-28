import * as fs from 'fs';
import * as path from 'path';

/**
 * 同時に発行する readdir/stat の上限。
 * 実測（45,656 ファイル）で逐次 803ms に対し並列 32 で 318ms、128 でも 317ms と
 * 頭打ちだったため 32 で固定する。走査コストはバイト数でなくファイル数に比例する。
 */
export const SCAN_CONCURRENCY = 32;

/**
 * 待ち行列付きの並列度制限。acquire で待たされた分は release から直接引き継ぐ。
 * 走査の呼び出し側が 1 つ作って共有する（measureTree が個別に作ると
 * 同時に走る本数だけ並列度が掛け算になり fd を食い潰すため）。
 */
export class ScanSemaphore {
  private active = 0;
  private queue: (() => void)[] = [];

  constructor(private readonly limit: number) {}

  acquire(): Promise<void> {
    if (this.active < this.limit) {
      this.active++;
      return Promise.resolve();
    }
    return new Promise((resolve) => this.queue.push(resolve));
  }

  release(): void {
    const next = this.queue.shift();
    // 待機者がいる場合は active を減らさずそのまま譲る
    if (next) next();
    else this.active--;
  }
}

export async function withSem<T>(sem: ScanSemaphore, fn: () => Promise<T>): Promise<T> {
  await sem.acquire();
  try {
    return await fn();
  } finally {
    sem.release();
  }
}

function sum(values: number[]): number {
  // スプレッド集計は大配列で throw し得るため reduce を使う
  return values.reduce((a, b) => a + b, 0);
}

/**
 * ディレクトリ配下（またはファイル単体）の合計バイト数。
 * 存在しないパスは 0 を返す（.cache 等が未作成でも落とさないため）。
 * symlink は辿らない（循環でハングしないため）。
 * エラーは対象ごとに握り潰す（1 件の EACCES で全体を落とさないため）。
 */
export async function measureTree(
  absPath: string,
  sem: ScanSemaphore = new ScanSemaphore(SCAN_CONCURRENCY)
): Promise<number> {
  const stats = await withSem(sem, () => fs.promises.lstat(absPath).catch(() => null));
  if (!stats) return 0;
  if (stats.isFile()) return stats.size;
  if (!stats.isDirectory()) return 0;
  return walkDir(absPath, sem);
}

async function walkDir(dir: string, sem: ScanSemaphore): Promise<number> {
  // acquire は readdir の間だけ保持する。子の待ち合わせ中に保持するとデッドロックする
  const entries = await withSem(sem, () =>
    fs.promises.readdir(dir, { withFileTypes: true }).catch(() => null)
  );
  if (!entries) return 0;

  const files: string[] = [];
  const dirs: string[] = [];
  for (const entry of entries) {
    const target = path.join(dir, entry.name);
    if (entry.isDirectory()) dirs.push(target);
    else if (entry.isFile()) files.push(target);
    // symlink / socket / fifo は集計しない
  }

  const [fileBytes, childBytes] = await Promise.all([
    Promise.all(
      files.map((file) =>
        withSem(sem, () =>
          fs.promises
            .stat(file)
            .then((s) => s.size)
            .catch(() => 0)
        )
      )
    ).then(sum),
    Promise.all(dirs.map((child) => walkDir(child, sem))).then(sum)
  ]);

  return fileBytes + childBytes;
}
