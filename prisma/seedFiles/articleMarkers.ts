/**
 * seed が書いた記事のフォルダに目印を付ける。
 *
 * 記事の .md は記事のサービス（createChildArticle / saveArticleBody）が作品の置き先へ書くので、
 * seed は書いた後で目印だけ付ける。目印は「次の seed で消してよい」印なので、
 * article.md 以外のファイル（ユーザーのもの）が混ざったフォルダには付けない。
 */
import fs from 'node:fs/promises';
import { logger } from '../../server/helpers/logger';
import { ARTICLE_FILE_NAME } from '../../server/helpers/contentArticle/articleFile';
import { writeSeedMarker } from './seedDirs';
import { GENERATOR_VERSION } from './seedFileSpec';

const MOD = 'seedArticleMarkers';

/** 目印を付けた contentId を返す */
export async function markArticleDirs(
  dirs: Array<{ contentId: number; absDir: string }>
): Promise<number[]> {
  const marked: number[] = [];
  for (const { contentId, absDir } of dirs) {
    let names: string[];
    try {
      names = await fs.readdir(absDir);
    } catch {
      continue;
    }
    const visible = names.filter((n) => !n.startsWith('.'));
    if (visible.some((n) => n !== ARTICLE_FILE_NAME)) {
      logger.warn(MOD, '記事以外のファイルがあるため目印を付けません', { contentId, absDir });
      continue;
    }
    await writeSeedMarker(absDir, contentId, GENERATOR_VERSION);
    marked.push(contentId);
  }
  return marked;
}
