export type SelectedItem =
  | { type: 'file'; file: File; previewUrl?: string }
  | {
      type: 'entry';
      archiveFile: File;
      entryName: string;
      entrySize: number;
      /** PDF ページエントリの場合にページ番号を保持（extractEntryBlob ルーティング用） */
      pdfPage?: number;
      previewUrl?: string;
      blob?: Blob;
    }
  | {
      /** 既存サーバーコンテンツのページ（ファイルを手元に持たない） */
      type: 'serverPage';
      contentId: number;
      page: number;
      entryName: string;
      entrySize: number;
      previewUrl: string; // ?q=light の URL
    };
