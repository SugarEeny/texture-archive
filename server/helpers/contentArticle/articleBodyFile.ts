// 記事の本文ファイル（.md）の読み書きと、作品ごとの直列化。
import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

/** 読む。ファイルが無ければ null（ENOENT 以外は投げる） */
export async function readArticleBodyFile(filePath: string): Promise<string | null> {
  try {
    return await fs.readFile(filePath, 'utf8');
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw e;
  }
}

/**
 * 同じフォルダの `.article.md.tmp-<uuid>` へ書いて rename する。フォルダが無ければ作る。
 * 一時ファイルを同じフォルダに置くのは、別ファイルシステムだと rename が原子的でないため。
 * 失敗したら一時ファイルを消して投げ、元のファイルは無傷。
 */
export async function writeArticleBodyFile(filePath: string, body: string): Promise<void> {
  const dir = path.dirname(filePath);
  await fs.mkdir(dir, { recursive: true });
  const tmp = path.join(dir, `.article.md.tmp-${randomUUID()}`);
  try {
    await fs.writeFile(tmp, body, 'utf8');
    await fs.rename(tmp, filePath);
  } catch (e) {
    await fs.rm(tmp, { force: true }).catch(() => undefined);
    throw e;
  }
}

// サーバーは 1 プロセス前提なので、ロックはプロセス内の Promise 連鎖で足りる。
// 上限と無効化: 待ちが空になったら Map から消すので、増え続けない（キャッシュではない）。
const tails = new Map<number, Promise<unknown>>();

/** 作品ごとに直列に実行する（同じ id の fn は順番待ち、別の id は並列）。fn の失敗は呼び出し元へ返し、後続を止めない */
export async function withArticleLock<T>(contentId: number, fn: () => Promise<T>): Promise<T> {
  const prev = tails.get(contentId) ?? Promise.resolve();
  const run = prev.then(fn, fn);
  const tail = run.then(
    () => undefined,
    () => undefined
  );
  tails.set(contentId, tail);
  try {
    return await run;
  } finally {
    // 自分より後ろに誰も並んでいなければ消す
    if (tails.get(contentId) === tail) tails.delete(contentId);
  }
}

export function resetArticleLocksForTest(): void {
  tails.clear();
}
