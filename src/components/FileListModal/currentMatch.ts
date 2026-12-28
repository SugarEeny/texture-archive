import type { CurrentThumbnail } from './pickerTypes';

/** 「現在のサムネイル」と照合するための識別子。行にも選択対象（subject）にも同じ形で取り出す */
export type CurrentKey =
  | { by: 'file'; file: File }
  | { by: 'entryName'; entryName: string; side: 'local' | 'server' }
  /** 動画のフレームは位置が違えば別物なので fileIndex だけ見る */
  | { by: 'frame'; fileIndex: number };

/** 識別子が current と一致するか（行・subject 共通の唯一の規則） */
export function matchesCurrent(key: CurrentKey | null, current?: CurrentThumbnail): boolean {
  if (!key || !current) return false;
  switch (key.by) {
    case 'file':
      return current.file != null && current.file === key.file;
    case 'entryName':
      return (
        current.entryName != null &&
        current.entryName === key.entryName &&
        (current.entrySource == null || current.entrySource === key.side)
      );
    case 'frame':
      return current.frame?.fileIndex === key.fileIndex;
  }
}
