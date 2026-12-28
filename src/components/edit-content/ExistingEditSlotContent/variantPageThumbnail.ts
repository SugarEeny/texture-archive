import { isImageFile } from '../../../utils/fileUtils';
import { api } from '../../../services/api';
import type { ArchiveEntry, ContentDetailFile } from '../../../types/ui';

/**
 * エントリ一覧のうち画像のみに絞った並び順で entryName の 1-based ページ番号を返す。
 * entries はサーバで numeric ソート済み（basename）。非画像エントリは除外される。
 * 見つからない / 非画像 の場合は null。
 */
export function imagePageNumber(entries: ArchiveEntry[], entryName: string): number | null {
  const imageEntries = entries.filter((e) => isImageFile(e.name));
  const idx = imageEntries.findIndex((e) => e.name === entryName);
  return idx === -1 ? null : idx + 1;
}

/**
 * 指定コンテンツのページを表示用の軽量プレビュー URL（q=light）で返す。
 * 版管理（?v=）はビューアと同じ api.getContentPageUrl に委譲し、finalize 後の
 * updatedAt 変化でキャッシュバストされる（registerPageVersion 登録済みが前提）。
 * 実際のサムネ保存は POST /thumbnail/from-page でサーバが行う（512px/webp75）。
 */
export function pagePreviewUrl(contentId: number, page: number): string {
  return api.getContentPageUrl(contentId, page, 'light');
}

/**
 * PDF: ページ数 N から ServerArchive 互換エントリ（1..N）を生成。
 * name は「ページ {n}」、size は 0（ファイルサイズ情報なし）。
 * 追加フローの buildPdfEntries（fileUtils.ts）と表記を揃える。
 */
export function pdfPageEntries(
  pageCount: number
): Array<{ name: string; size: number; page: number }> {
  return Array.from({ length: Math.max(0, pageCount) }, (_, i) => ({
    name: `ページ ${i + 1}`,
    size: 0,
    page: i + 1
  }));
}

/**
 * image タイプ: 個別画像ファイルを ServerArchive 互換エントリ配列へ変換。
 * page = fileIndex 昇順での 1-based 位置（サーバー resolvePageLocation と一致）。
 * 非画像ファイルは除外するが page 番号はフルリスト基準で採番する。
 */
export function imageFilePageEntries(
  files: ContentDetailFile[]
): Array<{ name: string; size: number; page: number }> {
  const sorted = [...files].sort((a, b) => a.fileIndex - b.fileIndex);
  return sorted
    .map((f, i) => ({ f, page: i + 1 }))
    .filter(({ f }) => f.fileName !== null && isImageFile(f.fileName))
    .map(({ f, page }) => ({ name: f.fileName!, size: f.fileSize ?? 0, page }));
}
