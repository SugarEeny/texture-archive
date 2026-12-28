// 記事の本文ファイルを ContentFile の並びから引く純関数。
import { articleFormatOf } from './articleFormat';

/** 本文を保存する既定のファイル名 */
export const ARTICLE_FILE_NAME = 'article.md';

/** ContentFile の並びから本文のファイルを引く。fileIndex の小さい順で最初に形式が分かるもの。無ければ null */
export function findArticleFile<T extends { fileIndex: number; fileName: string | null }>(
  files: readonly T[]
): T | null {
  let found: T | null = null;
  for (const f of files) {
    if (articleFormatOf(f.fileName) === null) continue;
    if (found === null || f.fileIndex < found.fileIndex) found = f;
  }
  return found;
}
