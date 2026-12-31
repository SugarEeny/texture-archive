import * as fs from 'fs';
import path from 'path';
import { HttpError } from '../HttpError';
import type { ImportFile } from './groupImportUnits';
import { resolveImportPath } from './importRoot';

export const IMPORT_FILES_CHANGED_MESSAGE =
  'スキャンの後にファイルが変わりました（このフォルダをスキャンし直してください）';

const byName = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true });

/**
 * 保存するときの名前（渡した順 = ページの順）。ビューアーも確定処理も名前の順に並べるので、
 * `98765432.jpg` と `98765432 (1).jpg` のように順が食い違うときだけ、頭に番号を付ける。
 */
export function stagedFileNames(relPaths: readonly string[]): string[] {
  const names = relPaths.map((relPath) => path.posix.basename(relPath).normalize('NFC'));
  const isInOrder = names.every((name, i) => i === 0 || byName(names[i - 1], name) < 0);
  if (isInOrder) return names;
  const width = Math.max(4, String(names.length).length);
  return names.map((name, i) => `${String(i + 1).padStart(width, '0')}_${name}`);
}

async function copyOne(rootRealPath: string, file: ImportFile, dest: string): Promise<void> {
  const source = await resolveImportPath(rootRealPath, file.relPath);
  // 同じプールの ZFS / Btrfs / APFS では中身を複製せずに済む。できない所では普通のコピーになる
  await fs.promises.copyFile(source, dest, fs.constants.COPYFILE_FICLONE);
  const [stat, copied] = await Promise.all([fs.promises.lstat(source), fs.promises.stat(dest)]);
  const isSame =
    stat.size === file.size &&
    Math.trunc(stat.mtimeMs) === file.mtimeMs &&
    copied.size === file.size;
  if (!isSame) throw new HttpError(409, IMPORT_FILES_CHANGED_MESSAGE);
  // 元の権限も写るので、読み取り専用のファイルでも後で動かせるようにする
  await fs.promises.chmod(dest, 0o644);
}

/**
 * 移行元のファイルを作業場所へコピーし、保存する名前を返す。失敗したら作業場所ごと消す。
 *
 * **移行元のパスを確定処理へ直接渡してはいけない。** 確定処理は渡されたファイルを動かすか
 * 消すので（`runFinalize`）、元のファイルが無くなる。
 */
export async function stageImportFiles({
  rootRealPath,
  files,
  destDir,
  onCopied
}: {
  rootRealPath: string;
  files: readonly ImportFile[];
  destDir: string;
  /** 1 ファイルをコピーし終えるたびに、済んだ数で呼ぶ */
  onCopied?: (done: number) => void;
}): Promise<string[]> {
  const names = stagedFileNames(files.map((file) => file.relPath));
  await fs.promises.rm(destDir, { recursive: true, force: true });
  await fs.promises.mkdir(destDir, { recursive: true });
  try {
    for (const [i, file] of files.entries()) {
      await copyOne(rootRealPath, file, path.join(destDir, names[i]));
      onCopied?.(i + 1);
    }
  } catch (err) {
    await fs.promises.rm(destDir, { recursive: true, force: true });
    throw err;
  }
  return names;
}
