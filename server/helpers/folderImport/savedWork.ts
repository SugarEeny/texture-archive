import * as fs from 'fs';
import path from 'path';
import type { PrismaClient } from '../prismaClient';
import { toAbsoluteContentPath } from '../storage';
import { getUploadPhase } from '../uploadTasks/busyContents';
import { stampFile, type FileStamp } from './fileStamp';
import { KeepSourceError, KEEP_REASONS } from './keepSource';

/** 作品に今保存されているファイル */
export interface SavedWork {
  contentId: number;
  title: string;
  files: FileStamp[];
}

/** 作品と、保存先のファイルを調べる。元ファイルを消してはいけない状態なら KeepSourceError */
export async function loadSavedWork(
  db: PrismaClient,
  dataDir: string,
  contentId: number
): Promise<SavedWork> {
  const content = await db.content.findUnique({
    where: { id: contentId },
    select: {
      title: true,
      label: true,
      path: true,
      deletedAt: true,
      parentContent: { select: { deletedAt: true } },
      contentFiles: { select: { fileName: true } }
    }
  });
  if (content === null) throw new KeepSourceError(KEEP_REASONS.noSavedFiles);
  // 本体だけをゴミ箱に入れても、バリアントの行には印が付かない
  if (content.deletedAt !== null || (content.parentContent?.deletedAt ?? null) !== null) {
    throw new KeepSourceError(KEEP_REASONS.trashed);
  }
  if ((await getUploadPhase(db, contentId)) !== null) throw new KeepSourceError(KEEP_REASONS.busy);
  if (content.path === null || content.contentFiles.length === 0) {
    throw new KeepSourceError(KEEP_REASONS.noSavedFiles);
  }
  const dir = toAbsoluteContentPath(dataDir, content.path);
  const files: FileStamp[] = [];
  for (const { fileName } of content.contentFiles) {
    const stamp = fileName === null ? null : await stampFile(path.join(dir, fileName));
    if (stamp === null) throw new KeepSourceError(KEEP_REASONS.noSavedFiles);
    files.push(stamp);
  }
  const { title, label } = content;
  return { contentId, title: label === null ? title : `${title}（${label}）`, files };
}

/** 調べた後で、作品も保存先のファイルも変わっていないか */
export async function assertStillSaved(
  db: PrismaClient,
  dataDir: string,
  work: SavedWork
): Promise<void> {
  const now = await loadSavedWork(db, dataDir, work.contentId);
  const isSame =
    now.files.length === work.files.length &&
    now.files.every((file, i) => file.version === work.files[i].version);
  if (!isSame) throw new KeepSourceError(KEEP_REASONS.savedChanged);
}

/** フォルダの同期に対応していないファイルシステムが返すもの */
const UNSUPPORTED_SYNC = new Set(['EINVAL', 'ENOTSUP', 'EISDIR', 'EPERM']);

/**
 * 保存先のファイルを、ディスクに書き込み終わるまで待つ。
 * 書き込みはしばらくメモリに溜まるので、先に元を消すと、停電で両方を失うことがある。
 */
export async function syncToDisk(files: readonly FileStamp[]): Promise<void> {
  const sync = async (target: string) => {
    const handle = await fs.promises.open(target, 'r');
    try {
      await handle.sync();
    } finally {
      await handle.close();
    }
  };
  for (const { absolute } of files) await sync(absolute);
  for (const dir of new Set(files.map(({ absolute }) => path.dirname(absolute)))) {
    await sync(dir).catch((err: NodeJS.ErrnoException) => {
      if (!UNSUPPORTED_SYNC.has(err.code ?? '')) throw err;
    });
  }
}
