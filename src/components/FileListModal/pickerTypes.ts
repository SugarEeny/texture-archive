import type { ContentDetailFile } from '../../types/contentDetail';
import type { ZipEntryInfo } from '../../utils/fileUtils';

/** 既存サーバー作品の書庫（ページ一覧）。FileListModal.tsx の ServerArchive と構造互換 */
export type ServerArchive = {
  contentId: number;
  fileName: string;
  entries: Array<{ name: string; size: number; page: number }>;
};

/** ファイル一覧モーダルが見せるデータの全体 */
export interface PickerSource {
  slotId: string;
  localFiles: File[];
  /** キーは `${slotId}_${file.name}_${file.size}` */
  zipContents: Map<string, ZipEntryInfo[]>;
  previewUrls?: Map<string, string>;
  serverArchives?: ServerArchive[];
  serverVideos?: { contentId: number; files: ContentDetailFile[] };
  /** 手元の行に「新規」印を付けるか */
  markLocalAsNew?: boolean;
}

/** 手元ファイルの種別（アイコン・プレビューの出し分け用） */
export type LocalMediaKind = 'image' | 'video' | 'audio' | 'other';

interface PickerRowBase {
  /** 一覧内で安定な鍵（選択・仮想化の key に使う） */
  key: string;
  name: string;
  /** バイト。不明（PDF ページ・サイズ未取得）は null */
  size: number | null;
  /** サムネイルにできる行か。書庫の行は常に false */
  pickable: boolean;
}

export type PickerRow =
  | (PickerRowBase & { kind: 'local-file'; file: File; media: LocalMediaKind })
  | (PickerRowBase & { kind: 'local-archive'; file: File; entryCount: number | null })
  | (PickerRowBase & { kind: 'local-entry'; archiveFile: File; entry: ZipEntryInfo })
  | (PickerRowBase & { kind: 'server-archive'; archive: ServerArchive; entryCount: number })
  | (PickerRowBase & {
      kind: 'server-page';
      contentId: number;
      page: number;
      entryName: string;
    })
  | (PickerRowBase & {
      kind: 'server-video';
      contentId: number;
      fileIndex: number;
      file: ContentDetailFile;
    });

/** 書庫の行（ドリルダウンできる行） */
export type PickerArchiveRow = Extract<PickerRow, { kind: 'local-archive' | 'server-archive' }>;

/** 現在のサムネイル（一覧で「現在」印を付ける判定に使う） */
export interface CurrentThumbnail {
  file?: File | null;
  entryName?: string;
  /** entryName がどちら側のエントリか。未指定なら手元・サーバーの両方と名前で照合する */
  entrySource?: 'local' | 'server';
  frame?: { fileIndex: number; ms: number };
}

/** 選んだ結果。previewUrl は呼び出し側が使い続けてよい新しい URL */
export type ThumbnailChoice =
  | { kind: 'file'; file: File; previewUrl: string; entryName?: string }
  | { kind: 'serverPage'; page: number; previewUrl: string; entryName: string }
  | { kind: 'serverFrame'; fileIndex: number; ms: number; previewUrl: string };
