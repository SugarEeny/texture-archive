/**
 * keep マニフェストに基づいて cbz / 独立ファイル群を再構築する。
 * - archive モード: 旧 cbz から指定エントリを抽出→新規ファイルと結合→新 cbz を生成
 * - files モード: 不要ファイルを削除、新規ファイルをコピー先へ配置
 * いずれも RebuildLayout を返す（後続のメタデータ再マップに使用）。
 */
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { archiveImagesToCbz, toAbsoluteContentPath } from './storage';
import { iterateCbzImageBuffers } from './cbzReader';
import { buildRebuildLayout, type KeepEntry, type RebuildLayout } from './slotRebuild';
import { shouldAutoArchive } from './finalizeUtils';
import type { PrismaClient } from './prismaClient';

type OldContentFile = { fileIndex: number; fileName: string | null };

async function fetchOldContentFiles(
  contentId: number,
  db: PrismaClient
): Promise<OldContentFile[]> {
  return db.contentFile.findMany({
    where: { contentId },
    select: { fileIndex: true, fileName: true }
  });
}

async function rebuildArchive(params: {
  oldCbzAbsPath: string;
  cbzName: string;
  keep: KeepEntry[];
  stagingDir: string;
  newStagingNames: string[];
  oldContentFiles: OldContentFile[];
  basePath: string;
}): Promise<{ savedPath: string; layout: RebuildLayout }> {
  const { oldCbzAbsPath, cbzName, keep, stagingDir, newStagingNames, oldContentFiles, basePath } =
    params;

  const layout = buildRebuildLayout(oldContentFiles, keep, newStagingNames, 'archive', cbzName);
  if (layout.length === 0) return { savedPath: basePath, layout };

  // 旧 cbz エントリを抽出: oldFileName → Buffer
  const entryBuffers = new Map<string, Buffer>();
  for await (const entry of iterateCbzImageBuffers(oldCbzAbsPath)) {
    entryBuffers.set(entry.name, entry.buffer);
  }

  // 一時ディレクトリに新連番名で書き出す
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ta-keeprebuild-'));
  const tempFiles: { path: string; originalName: string }[] = [];
  try {
    for (const page of layout) {
      if (page.source.kind === 'kept') {
        const buf = entryBuffers.get(page.source.oldFileName!);
        if (!buf) continue; // ベストエフォート
        const outPath = path.join(tmpDir, page.newFileName!);
        await fs.promises.writeFile(outPath, buf);
        tempFiles.push({ path: outPath, originalName: page.newFileName! });
      } else {
        const srcPath = path.join(stagingDir, page.source.stagingName);
        const outPath = path.join(tmpDir, page.newFileName!);
        await fs.promises.copyFile(srcPath, outPath);
        tempFiles.push({ path: outPath, originalName: page.newFileName! });
      }
    }
    // cbzName を渡して元のファイル名で in-place 上書き（孤児ファイル防止）
    const savedPath = await archiveImagesToCbz(basePath, tempFiles, cbzName);
    return { savedPath, layout };
  } finally {
    // tmp に残ったファイルをクリーンアップ（archiveImagesToCbz が削除済みの場合もある）
    if (fs.existsSync(tmpDir)) fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

async function rebuildFiles(params: {
  oldContentDir: string;
  keep: KeepEntry[];
  stagingDir: string;
  newStagingNames: string[];
  oldContentFiles: OldContentFile[];
  basePath: string;
}): Promise<{ savedPath: string; layout: RebuildLayout }> {
  const { oldContentDir, keep, stagingDir, newStagingNames, oldContentFiles, basePath } = params;

  const layout = buildRebuildLayout(oldContentFiles, keep, newStagingNames, 'files', null);
  const savedPath = basePath;
  fs.mkdirSync(savedPath, { recursive: true });

  // 削除対象: keep に含まれない fileIndex のファイルを削除
  const keepFileIndices = new Set(keep.map((k) => k.fileIndex));
  for (const f of oldContentFiles) {
    if (!keepFileIndices.has(f.fileIndex) && f.fileName) {
      const absPath = path.join(oldContentDir, f.fileName);
      if (fs.existsSync(absPath)) fs.unlinkSync(absPath);
    }
  }

  // 新規 staging ファイルをコピー
  for (const page of layout) {
    if (page.source.kind === 'new') {
      const src = path.join(stagingDir, page.source.stagingName);
      const dst = path.join(savedPath, page.source.stagingName);
      if (fs.existsSync(src)) await fs.promises.copyFile(src, dst);
    }
  }

  return { savedPath, layout };
}

export type KeepRebuildResult = { savedPath: string; layout: RebuildLayout };

/** keep マニフェストに基づいてコンテンツファイルを再構築する */
export async function applyKeepRebuild(params: {
  contentId: number;
  keep: KeepEntry[];
  stagingDir: string;
  basePath: string;
  slotContentTypeId: string | null | undefined;
  db: PrismaClient;
  dataDir: string;
  oldContentRelPath: string | null;
}): Promise<KeepRebuildResult> {
  const {
    contentId,
    keep,
    stagingDir,
    basePath,
    slotContentTypeId,
    db,
    dataDir,
    oldContentRelPath
  } = params;

  const oldContentFiles = await fetchOldContentFiles(contentId, db);
  const stagingExists = fs.existsSync(stagingDir);
  const newStagingNames = stagingExists ? fs.readdirSync(stagingDir) : [];

  const isArchive = shouldAutoArchive(slotContentTypeId ?? undefined);

  if (isArchive && oldContentFiles.length > 0) {
    const oldContentDir = oldContentRelPath
      ? toAbsoluteContentPath(dataDir, oldContentRelPath)
      : basePath;
    const cbzFile = oldContentFiles.find((f) => f.fileName?.endsWith('.cbz'));
    const cbzName = cbzFile?.fileName ?? 'content.cbz';
    const oldCbzAbsPath = path.join(oldContentDir, cbzName);
    return rebuildArchive({
      oldCbzAbsPath,
      cbzName,
      keep,
      stagingDir,
      newStagingNames,
      oldContentFiles,
      basePath
    });
  }

  // 独立ファイル格納（画像・動画・音声・小説など、cbz にしない形式はディレクトリ直下の独立ファイル）
  const oldContentDir = oldContentRelPath
    ? toAbsoluteContentPath(dataDir, oldContentRelPath)
    : basePath;
  return rebuildFiles({
    oldContentDir,
    keep,
    stagingDir,
    newStagingNames,
    oldContentFiles,
    basePath
  });
}
