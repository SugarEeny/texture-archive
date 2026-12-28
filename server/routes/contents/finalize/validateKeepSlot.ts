import * as fs from 'fs';
import type { PrismaClient } from '../../../helpers/prismaClient';
import type { KeepEntry } from '../../../helpers/slotRebuild';
import { validateSlotFiles } from '../../../helpers/finalizeValidation';

/**
 * 編集で既存ファイルを残したまま新しいファイルを足す（keep 経路）時の検査。
 * 通常経路と同じ規則を、残す既存ファイル（削除予定を除く）の書庫と合算して当てる。
 * 同じ書庫に属する複数ページ（cbz のエントリ）は 1 つと数える
 */
export async function validateKeepSlot(params: {
  db: PrismaClient;
  contentId: number;
  keep: KeepEntry[];
  slotDir: string;
  slotContentTypeId: string | undefined;
}): Promise<string | null> {
  const { db, contentId, keep, slotDir, slotContentTypeId } = params;
  const [oldFiles, stagedNames] = await Promise.all([
    db.contentFile.findMany({ where: { contentId }, select: { fileIndex: true, fileName: true } }),
    fs.promises.readdir(slotDir).catch(() => [] as string[])
  ]);
  const keptIndexes = new Set(keep.map((k) => k.fileIndex));
  const keptNames = new Set<string>();
  for (const f of oldFiles) {
    if (f.fileName && keptIndexes.has(f.fileIndex)) keptNames.add(f.fileName);
  }
  return validateSlotFiles(slotDir, stagedNames, slotContentTypeId, [...keptNames]);
}
