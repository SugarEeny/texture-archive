/**
 * 採録に添える実体ファイル（束 = CollectedFileSet）の置き場と保存名。
 *
 * 置き場は `data/.inbox/files/<setId>/`。ディレクトリ名を数値の setId にするのは
 * `.staging/<contentId>` と同じく、送り手の文字列をパスに入れないため。
 *
 * ## 順序はファイル名で運ぶ
 * 束の中の順序は宣言した配列の位置だけで決まり、拡張が付けたファイル名は一切使わない。
 * 保存名は位置から作る `0001.<形式>` で、4 桁ゼロ埋めにより cbz 化（`localeCompare(…, 'ja')`、
 * 数値比較なし）とビューアー（numeric 比較）のどちらで並べても同じ順序になる。
 */

import path from 'path';

/** 置き場（data 相対）。`.gitignore` の `data/.*` とスキャン除外に乗る（サムネイルと同じ流儀） */
export const INBOX_FILES_DIR = '.inbox/files';

/** 1 束のファイル数の上限。保存名の桁数（4 桁）はこれに収まるように選んである */
export const MAX_FILES_PER_SET = 500;

/** 0 始まりの位置から、保存名の拡張子より前（`0001.`）を作る。届いたかの判定はこの接頭辞で見る */
export function storedFilePrefix(index: number): string {
  if (!Number.isInteger(index) || index < 0 || index >= MAX_FILES_PER_SET) {
    throw new RangeError(`index out of range: ${index}`);
  }
  return `${String(index + 1).padStart(4, '0')}.`;
}

/** 0 始まりの位置から保存名を作る */
export function storedFileName(index: number, ext: string): string {
  return `${storedFilePrefix(index)}${ext}`;
}

/** 束のディレクトリ（絶対パス） */
export function fileSetDir(dataDir: string, setId: number): string {
  if (!Number.isInteger(setId) || setId <= 0) {
    throw new RangeError(`invalid setId: ${setId}`);
  }
  return path.join(dataDir, INBOX_FILES_DIR, String(setId));
}
