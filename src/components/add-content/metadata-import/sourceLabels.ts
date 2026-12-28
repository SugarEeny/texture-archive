import type { ExtractedMetadata, MetadataSource } from '../../../utils/fileMetadata/types';
import type { CollectedDialogContext } from '../../../utils/collected/collectedTypes';

/** ダイアログで「どこから読んだのか」を示すラベル */
export const SOURCE_LABELS: Record<MetadataSource, string> = {
  audio: '音声ファイルのタグ',
  comicinfo: 'ComicInfo.xml',
  epub: 'epub のメタデータ',
  collected: '採録（ブラウザ拡張）'
};

/** 出所の1行。採録由来は鍵まで、ファイル由来は解析元 + 打ち切りの断り書き */
export function sourceLabelOf(
  metadata: ExtractedMetadata | null,
  collected: CollectedDialogContext | undefined
): string {
  if (!metadata) return '';
  if (collected) return `採録（${collected.platformName}）· ${collected.externalId}`;
  const truncatedNote = metadata.truncated ? ' / 先頭 200 ファイルから判定' : '';
  return `${SOURCE_LABELS[metadata.source]} より${truncatedNote}`;
}
