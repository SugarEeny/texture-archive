// ComicInfo.xml 書き出し（DB → XML）に対応する作品かどうかの判定（純関数）。
// 詳細ページの ⋮ メニューに「ComicInfo.xml を表示」を出すかを、追加の API 呼び出し無しで決める。
import type { ContentDetail } from '../types/ui';
import { isPdfBackedDetail } from './pdfContent';

const EXPORTABLE_CONTENT_TYPES = new Set(['manga', 'cg']);

export function canExportComicInfo(
  content: Pick<ContentDetail, 'contentTypeId' | 'path' | 'files'>
): boolean {
  if (!EXPORTABLE_CONTENT_TYPES.has(content.contentTypeId)) return false;
  if (content.path === null) return false;
  if (content.files.length !== 1) return false;
  if (isPdfBackedDetail(content.files)) return false;
  return true;
}
