// 作品ファイル（束）の kind ごとのアイコン。取り込みダイアログ・/inbox の右パネルと一覧のバッジ・
// 追加ページのスロットで共有する（表を部品ごとに持たない）。

import { BookOpenText, File, Film, ImageIcon, Music, type LucideIcon } from 'lucide-react';
import type { CollectedFileKind } from '../../../server/helpers/inbox/files/collectedFilesSchema';

export const COLLECTED_FILE_KIND_ICONS: Record<CollectedFileKind, LucideIcon> = {
  images: ImageIcon,
  text: BookOpenText,
  audio: Music,
  video: Film,
  other: File
};
