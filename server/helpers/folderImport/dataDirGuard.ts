import * as fs from 'fs';
import path from 'path';
import type { PrismaClient } from '../prismaClient';
import { toAbsoluteContentPath } from '../storage';

/** 一度に調べるフォルダの数 */
const STAT_BATCH = 64;

export interface DataDirGuard {
  /** `dir` から `rootRealPath` までのどこかが、アプリのデータの置き場所か */
  isInsideData(dir: string, rootRealPath: string): Promise<boolean>;
}

async function identityOf(dir: string): Promise<string | null> {
  const stat = await fs.promises.stat(dir, { bigint: true }).catch(() => null);
  return stat?.isDirectory() ? `${stat.dev}:${stat.ino}` : null;
}

/**
 * 移行元のフォルダが、実はアプリのデータの置き場所ではないかを見分ける。
 *
 * 同じ場所を別の名前でつないでいると（データセットの親を移行元にした、など）、パスを比べても
 * 分からない（`openImportRoot` の検査を通る）。そこで消すと作品のファイルを失うので、
 * フォルダの実体（デバイスと inode）で比べる。NFS / SMB 越しにつないだものは見分けられない。
 */
export async function createDataDirGuard(db: PrismaClient, dataDir: string): Promise<DataDirGuard> {
  const contents = await db.content.findMany({
    where: { path: { not: null } },
    select: { path: true }
  });
  const dirs = new Set([dataDir]);
  const children = await fs.promises.readdir(dataDir, { withFileTypes: true });
  for (const entry of children) if (entry.isDirectory()) dirs.add(path.join(dataDir, entry.name));
  for (const content of contents) {
    const own = toAbsoluteContentPath(dataDir, content.path!);
    dirs.add(own);
    dirs.add(path.dirname(own));
  }

  const protectedDirs = new Set<string>();
  const all = [...dirs];
  for (let i = 0; i < all.length; i += STAT_BATCH) {
    const found = await Promise.all(all.slice(i, i + STAT_BATCH).map(identityOf));
    for (const identity of found) if (identity !== null) protectedDirs.add(identity);
  }

  return {
    async isInsideData(dir, rootRealPath) {
      for (let current = dir; ; current = path.dirname(current)) {
        const identity = await identityOf(current);
        // 確かめられないフォルダは、消さない側に倒す
        if (identity === null || protectedDirs.has(identity)) return true;
        if (current === rootRealPath || current === path.dirname(current)) return false;
      }
    }
  };
}
