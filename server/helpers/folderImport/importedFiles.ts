import * as fs from 'fs';
import path from 'path';
import { listCbzImageEntryNames } from '../cbzReader';
import { isImageContentType } from '../finalizeValidation';
import type { PrismaClient } from '../prismaClient';
import { defaultContentRelativePath, toAbsoluteContentPath } from '../storage';
import type { ImportFile } from './groupImportUnits';

// 途中で落ちた取り込みの続きを行うための、作品のフォルダの調べ方と片付け方

/** 確定処理が、バラの画像をまとめて作る書庫の名前（`archiveImagesToCbz` の既定） */
const ARCHIVED_NAME = 'content.cbz';

/** 作品のフォルダの直下のファイル（`.meta` などの付随物は除く） */
async function listContentFileNames(dir: string): Promise<string[]> {
  const entries = await fs.promises.readdir(dir, { withFileTypes: true }).catch(() => []);
  return entries.filter((e) => e.isFile() && !e.name.startsWith('.')).map((e) => e.name);
}

/** 作品にあるファイルが、この取り込みで置いたものか。人が後から入れたものを消さないために見る */
export async function holdsImportedFiles(
  dir: string,
  files: readonly ImportFile[],
  stagedNames: readonly string[]
): Promise<boolean> {
  const existing = await listContentFileNames(dir);
  if (existing.length === 1 && existing[0] === ARCHIVED_NAME && stagedNames[0] !== ARCHIVED_NAME) {
    const inside = await listCbzImageEntryNames(path.join(dir, ARCHIVED_NAME)).catch(() => []);
    return inside.length === stagedNames.length && inside.every((n, i) => n === stagedNames[i]);
  }
  if (existing.length !== stagedNames.length) return false;
  const sizes = new Map(stagedNames.map((name, i) => [name, files[i].size]));
  const stats = await Promise.all(existing.map((name) => fs.promises.stat(path.join(dir, name))));
  return existing.every((name, i) => sizes.get(name) === stats[i].size);
}

/** ファイルとページの情報まで、全部そろっているか */
export async function isFinalized(db: PrismaClient, contentId: number): Promise<boolean> {
  const [content, imageMetaCount] = await Promise.all([
    db.content.findUniqueOrThrow({
      where: { id: contentId },
      select: { path: true, contentTypeId: true, contentFiles: { select: { length: true } } }
    }),
    db.imageMeta.count({ where: { contentId } })
  ]);
  if (content.path === null || content.contentFiles.length === 0) return false;
  if (!isImageContentType(content.contentTypeId ?? undefined)) return true;
  return imageMetaCount >= content.contentFiles.reduce((sum, file) => sum + (file.length ?? 1), 0);
}

/** 置きかけのファイルとページの情報を消し、確定処理をやり直せる状態に戻す */
export async function resetPartialImport(
  db: PrismaClient,
  dataDir: string,
  contentId: number,
  stagedNames: readonly string[]
): Promise<void> {
  const dir = toAbsoluteContentPath(dataDir, defaultContentRelativePath(contentId));
  const ours = new Set([...stagedNames, ARCHIVED_NAME]);
  for (const name of await listContentFileNames(dir)) {
    if (ours.has(name)) await fs.promises.rm(path.join(dir, name));
  }
  await db.$transaction([
    db.contentFile.deleteMany({ where: { contentId } }),
    db.imageMeta.deleteMany({ where: { contentId } }),
    db.content.update({ where: { id: contentId }, data: { path: null } })
  ]);
}
