import path from 'path';
import fs from 'fs';
import type { PrismaClient } from '../prismaClient';
import { ensureDir } from './directory';

/** サムネ/生成メタを格納するサブフォルダ名（ドット接頭辞でスキャン自動除外） */
export const META_DIR_NAME = '.meta';

/** コンテンツの meta ディレクトリ（サムネ等）の絶対パスを返す */
export function buildMetaDir(basePath: string): string {
  return path.join(basePath, META_DIR_NAME);
}

/**
 * path の無い作品の既定の置き場所（data 相対）。サムネイルは作品を作った時点でここの `.meta` へ
 * 書かれるので、path が入る前（finalize の前・ファイルを持たない作品）の作品もここに実体を持つ。
 * 削除（contentPurge）と使用量の集計（storage/usage/cache）も同じ場所を見る。
 */
export function defaultContentRelativePath(contentId: number): string {
  return `contents/${contentId}`;
}

/**
 * 作品の置き場所（絶対パス）を返す。
 *
 * 作品に path があればそれを返す（実体の置き場所は最初に置いたときに決まり、Content.path に残る。
 * 統合前の置き方 `contents/{種類}/{持ち主}/{id}` で置いた作品もそのまま読む）。
 * 無ければ `data/contents/{content_id}/`。作品の種類・持ち主は見ないので、後から変えても
 * 置き場所の名前と中身が食い違わない。バリアントも自分の id のフォルダを持つ。
 */
export async function buildContentPath(
  contentId: number,
  dataDir: string,
  prisma: PrismaClient
): Promise<string> {
  const content = await prisma.content.findUnique({
    where: { id: contentId },
    select: { id: true, path: true }
  });

  if (!content) {
    throw new Error(`Content not found: ${contentId}`);
  }

  if (content.path) {
    return toAbsoluteContentPath(dataDir, content.path);
  }

  return path.join(dataDir, defaultContentRelativePath(content.id));
}

export function toDataRelativePath(dataDir: string, absolutePath: string): string {
  return path.relative(dataDir, absolutePath).replace(/\\/g, '/');
}

export function toAbsoluteContentPath(dataDir: string, relativePath: string): string {
  if (path.isAbsolute(relativePath)) return relativePath;
  return path.join(dataDir, relativePath);
}

/**
 * Save uploaded files to the appropriate storage location.
 *
 * Files are stored directly in basePath (no slot subfolder).
 * e.g., basePath/original_file.jpg
 *
 * @param basePath  - Content directory (absolute)
 * @param tempFiles - Array of temporary file paths from Tus upload
 * @returns The absolute path of the saved content directory (= basePath)
 */
export async function saveContentFiles(
  basePath: string,
  tempFiles: { path: string; originalName: string }[]
): Promise<string> {
  ensureDir(basePath);

  for (const file of tempFiles) {
    const dest = path.join(basePath, file.originalName);
    await fs.promises.rename(file.path, dest);
  }

  return basePath;
}
