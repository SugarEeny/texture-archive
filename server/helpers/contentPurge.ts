import * as fs from 'fs';
import path from 'path';
import type { PrismaClient } from './prismaClient';
import { defaultContentRelativePath, removeIfEmpty, toAbsoluteContentPath } from './storage';
import { logger } from './logger';
import { clearPageCache } from './pageCache';

async function removeDir(dir: string): Promise<void> {
  try {
    await fs.promises.rm(dir, { recursive: true, force: true });
  } catch (err) {
    logger.warn('delete', `Failed to delete files at ${dir}`, { err });
  }
}

/**
 * コンテンツ本体の実ファイル（フォルダごと）・受け取り途中の置き場・ページキャッシュを消す
 * （DB 行は消さない）。
 *
 * 各コンテンツは自身の path ディレクトリを持つ自己完結構造なので、
 * 本体もバリアントも同じ手順で消せる。
 *
 * ファイル削除の失敗は握り潰して warn に留める。ここで throw すると
 * 「実体は残っているのに DB 行だけ消える／その逆」の中途半端な状態を
 * 呼び出し側が判断できなくなるため、DB 行の削除まで進めることを優先する。
 */
async function purgeOwnFiles(dataDir: string, contentPath: string | null, id: number) {
  // path は finalize が成功して初めて入る。サムネイルは作品を作った時点で既定の置き場の .meta へ
  // 書かれるので、path が無ければそこを消す
  const ownDir = toAbsoluteContentPath(dataDir, contentPath ?? defaultContentRelativePath(id));
  await removeDir(ownDir);
  await removeIfEmpty(path.dirname(ownDir));
  // 移す前に止まったアップロードの置き場。作品が消えると誰も finalize しない
  await removeDir(path.join(dataDir, '.staging', String(id)));
  await clearPageCache(dataDir, id).catch((err) =>
    logger.warn('delete', 'clearPageCache failed', { id, err })
  );
}

/**
 * 完全削除の前処理: 対象自身と（メインコンテンツなら）子バリアントの実ファイル・
 * ページキャッシュを消す。DB 行の削除は呼び出し側（バリアントは cascade で消える）。
 *
 * @param parentContentId 対象が持つ値。null（＝メインコンテンツ）のときだけ子を辿る
 */
export async function purgeContentFiles(
  db: PrismaClient,
  dataDir: string,
  content: { id: number; path: string | null; parentContentId: number | null }
): Promise<void> {
  if (content.parentContentId === null) {
    // メインコンテンツ: バリアントは兄弟配置になったため個別に削除する
    const children = await db.content.findMany({
      where: { parentContentId: content.id },
      select: { id: true, path: true }
    });
    for (const child of children) {
      await purgeOwnFiles(dataDir, child.path, child.id);
    }
  }
  await purgeOwnFiles(dataDir, content.path, content.id);
}
