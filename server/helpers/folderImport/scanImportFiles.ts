import * as fs from 'fs';
import path from 'path';
import { ScanSemaphore, SCAN_CONCURRENCY, withSem } from '../storage/usage/walk';
import type { ImportFile } from './groupImportUnits';
import { resolveImportPath } from './importRoot';

export interface ScanImportResult {
  /** relPath は移行元からの相対。無視するファイルも含む（数えるのはまとめる側） */
  files: ImportFile[];
  /** たどらなかったリンクの数 */
  linkCount: number;
  /** 読めなかった場所（移行元からの相対） */
  unreadable: string[];
}

export interface ScanImportOptions {
  isCanceled?: () => boolean;
  /** 読まないフォルダ（移行元からの相対）。別の設定で走査済みのもの */
  skipDirs?: ReadonlySet<string>;
  /** 見つけたファイルの数が増えるたびに呼ぶ */
  onProgress?: (fileCount: number) => void;
}

/**
 * フォルダの下のファイルを全部集める（読むだけ）。
 * リンクはたどらない。移行元の外のファイルを拾ったり、循環して終わらなくなったりするため。
 */
export async function scanImportFiles(
  rootRealPath: string,
  relPath: string,
  options: ScanImportOptions = {}
): Promise<ScanImportResult> {
  const { isCanceled = () => false, skipDirs, onProgress } = options;
  // 移行元の外を指していないかの確認。中のリンクはたどらないので、以降は移行元からの相対でよい
  await resolveImportPath(rootRealPath, relPath);
  const sem = new ScanSemaphore(SCAN_CONCURRENCY);
  const result: ScanImportResult = { files: [], linkCount: 0, unreadable: [] };

  const visitFile = async (rel: string): Promise<void> => {
    const stat = await withSem(sem, () =>
      fs.promises.lstat(path.join(rootRealPath, rel)).catch(() => null)
    );
    if (stat === null) result.unreadable.push(rel);
    else result.files.push({ relPath: rel, size: stat.size, mtimeMs: Math.trunc(stat.mtimeMs) });
  };

  // 枠は読む間だけ持つ。子を待つ間も持っていると、深い階層で枠が尽きて止まる
  const visitDir = async (rel: string): Promise<void> => {
    if (isCanceled() || skipDirs?.has(rel)) return;
    const entries = await withSem(sem, () =>
      fs.promises.readdir(path.join(rootRealPath, rel), { withFileTypes: true }).catch(() => null)
    );
    if (entries === null) {
      result.unreadable.push(rel);
      return;
    }
    await Promise.all(
      entries.map((entry) => {
        const child = rel === '' ? entry.name : `${rel}/${entry.name}`;
        if (entry.isSymbolicLink()) result.linkCount += 1;
        else if (entry.isDirectory()) return visitDir(child);
        else if (entry.isFile()) return visitFile(child);
        return undefined;
      })
    );
    onProgress?.(result.files.length);
  };

  await visitDir(relPath);
  return result;
}
