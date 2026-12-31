import * as fs from 'fs';
import path from 'path';
import { HttpError } from '../HttpError';
import type { FolderImportFolderDto } from './importDtoTypes';
import { isIgnoredImportPath } from './importFileRules';

export type ImportRootStatus =
  | {
      available: true;
      realPath: string;
      /** 書き込めるか。読み取り専用でつないであれば、元のファイルを消す選択肢は出さない */
      writable: boolean;
    }
  | { available: false; reason: 'missing' | 'overlaps-data' };

/** 移行元のファイルを消せない理由。読み取り専用でつないでいるか、フォルダに書き込む権限が無いか */
export type ImportWriteProblem = 'read-only' | 'no-permission';

export async function findWriteProblem(rootRealPath: string): Promise<ImportWriteProblem | null> {
  try {
    await fs.promises.access(rootRealPath, fs.constants.W_OK);
    return null;
  } catch (err) {
    return (err as NodeJS.ErrnoException).code === 'EROFS' ? 'read-only' : 'no-permission';
  }
}

function isSameOrInside(parent: string, child: string): boolean {
  const rel = path.relative(parent, child);
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel));
}

/** 移行元（IMPORT_DIR）が使えるかを確かめ、リンクを解いた実体のパスを返す */
export async function openImportRoot(
  importDir: string,
  dataDir: string
): Promise<ImportRootStatus> {
  let realPath: string;
  try {
    realPath = await fs.promises.realpath(importDir);
    if (!(await fs.promises.stat(realPath)).isDirectory()) throw new Error('not a directory');
  } catch {
    return { available: false, reason: 'missing' };
  }
  const realDataDir = await fs.promises.realpath(dataDir).catch(() => path.resolve(dataDir));
  if (isSameOrInside(realPath, realDataDir) || isSameOrInside(realDataDir, realPath)) {
    return { available: false, reason: 'overlaps-data' };
  }
  const writable = await fs.promises
    .access(realPath, fs.constants.W_OK)
    .then(() => true)
    .catch(() => false);
  return { available: true, realPath, writable };
}

/** 移行元からの相対パスとして使える形か。'' は移行元そのもの */
function isPlainRelativePath(relPath: string): boolean {
  if (relPath === '') return true;
  if (relPath.includes('\0')) return false;
  return relPath.split('/').every((part) => part !== '' && part !== '.' && part !== '..');
}

/**
 * 移行元からの相対パスを、実体の絶対パスにする。**移行元の外へ出るものは 400**。
 * 走査のときと、コピーの直前の 2 回通す（間にリンクへ差し替えられても外を読まないため）。
 */
export async function resolveImportPath(rootRealPath: string, relPath: string): Promise<string> {
  if (!isPlainRelativePath(relPath)) throw new HttpError(400, 'フォルダの指定が不正です');
  let resolved: string;
  try {
    resolved = await fs.promises.realpath(path.join(rootRealPath, relPath));
  } catch {
    throw new HttpError(404, `移行元に見つかりません: ${relPath}`);
  }
  if (!isSameOrInside(rootRealPath, resolved)) {
    throw new HttpError(400, '移行元の外を指すフォルダは使えません');
  }
  return resolved;
}

/** 直下のフォルダ。リンクは出さない（走査でもたどらないため） */
export async function listImportFolders(
  rootRealPath: string,
  relPath: string
): Promise<FolderImportFolderDto[]> {
  const dir = await resolveImportPath(rootRealPath, relPath);
  const entries = await fs.promises.readdir(dir, { withFileTypes: true });
  return entries
    .filter((entry) => entry.isDirectory() && !isIgnoredImportPath(entry.name))
    .map((entry) => ({
      name: entry.name.normalize('NFC'),
      relPath: relPath === '' ? entry.name : `${relPath}/${entry.name}`
    }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
}
