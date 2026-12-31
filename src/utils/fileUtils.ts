import type { CollectedSlotFiles } from './collected/collectedTypes';

/** ファイル名から最後の拡張子を除去する（dotfile・拡張子なしはそのまま） */
export function stripFileExtension(name: string): string {
  const dot = name.lastIndexOf('.');
  if (dot <= 0) return name;
  return name.slice(0, dot);
}

/** Zip entry info for display */
export interface ZipEntryInfo {
  name: string;
  size: number;
  /** PDF ページエントリの場合にページ番号（1始まり）を保持する */
  pdfPage?: number;
}

/** ファイルの識別に必要なメタデータ（File オブジェクトなしで保持可能）*/
export interface FileMeta {
  name: string;
  size: number;
  lastModified: number;
  type: string;
}

/** A file slot: either "main" content or a variant */
export interface FileSlot {
  id: string;
  type: 'main' | 'variant';
  files: File[];
  label: string;
  contentTypeId: string;
  // variant 専用フィールド（オプショナル）
  maturityRatingId?: string;
  score?: number | null;
  creators?: Array<{ id: number | null; name: string; roleId: string }>;
  tags?: Array<{ id: number | null; name: string; primaryParentTitle?: string | null }>;
  /** リロード後の再開時に File オブジェクトの代わりに保持するメタデータ */
  fileMetas?: FileMeta[];
  /** 採録の作品ファイル（束）をこのスロットへ乗せた場合の中身。手元の files とは排他 */
  collectedFiles?: CollectedSlotFiles;
  /** スロットごとのサムネイル状態（main / variant 共通） */
  thumbnailFile?: File | null;
  thumbnailPreview?: string;
  thumbnailEntryName?: string;
  isThumbnailManual?: boolean;
  /**
   * 既存バリアントの in-place リビルド用。finalize に existingContentId として渡す。
   * undefined = 新規作成スロット / number = 既存 Content の id
   */
  existingContentId?: number;
  /**
   * per-slot keep マニフェスト（既存バリアントのページ削除 / 全 keep で APPEND）。
   * finalize の slots[i].keep として送信される。
   */
  keep?: Array<{ fileIndex: number; entryName: string | null }>;
}

// Storage constants (synced with server/helpers/storage.ts)
export const AUDIO_VIDEO_EXTENSIONS = new Set([
  'mp3',
  'flac',
  'wav',
  'aac',
  'ogg',
  'wma',
  'm4a',
  'opus',
  'mp4',
  'mkv',
  'avi',
  'mov',
  'wmv',
  'webm',
  'flv',
  'm4v'
]);
/**
 * 画像として受け付け・分類する拡張子（スロットの種類判定と種別ラベル）。
 * ブラウザで表示できるとは限らない — psd / clip はサーバで描画する。表示可否は isImageFile
 */
export const IMAGE_EXTENSIONS = new Set([
  'jpg',
  'jpeg',
  'png',
  'gif',
  'bmp',
  'webp',
  'avif',
  'tiff',
  'svg',
  'psd',
  'clip'
]);
export const ARCHIVE_EXTENSIONS = new Set([
  'zip',
  'cbz',
  'cbr',
  'rar',
  '7z',
  'cb7',
  'tar',
  'gz',
  'bz2'
]);

/** Format file size for display */
export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes < 1024 ** 4) return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
  return `${(bytes / 1024 ** 4).toFixed(2)} TB`;
}

/**
 * ブラウザの <img> で表示できる画像か（プレビュー・自動サムネ・サムネ選択の対象）。
 * psd / clip はサーバで描画するので含めない。受け付け・分類は IMAGE_EXTENSIONS
 */
export function isImageFile(name: string): boolean {
  const ext = name.split('.').pop()?.toLowerCase() || '';
  return ['jpg', 'jpeg', 'png', 'gif', 'bmp', 'webp', 'avif', 'svg'].includes(ext);
}

/** Check if file is a video for thumbnail generation
 *  （ブラウザの <video> で再生できる形式だけ。avi / wmv / flv は再生できないので含めない） */
export function isVideoFile(name: string): boolean {
  const ext = name.split('.').pop()?.toLowerCase() || '';
  return ['mp4', 'm4v', 'webm', 'ogg', 'mov', 'mkv'].includes(ext);
}

/** Check if file is a zip/archive for content listing */
export function isArchiveFile(name: string): boolean {
  const ext = name.split('.').pop()?.toLowerCase() || '';
  return ARCHIVE_EXTENSIONS.has(ext);
}

/** ブラウザで読める zip 形式か（zip/cbz のみ） */
export function isReadableArchive(name: string): boolean {
  const ext = name.split('.').pop()?.toLowerCase() || '';
  return ext === 'zip' || ext === 'cbz';
}

/** ファイル名が PDF か */
export function isPdfFileName(name: string): boolean {
  return (name.split('.').pop()?.toLowerCase() || '') === 'pdf';
}

/**
 * ファイルがエントリを持つコンテナか（zip/cbz 系 または PDF）。
 * 表示上で「エントリ一覧を展開するか」の判定にのみ使う。
 * 実際の zip 読み取りには isArchiveFile / isReadableArchive を維持すること。
 */
export function isEntryContainerFile(name: string): boolean {
  return isArchiveFile(name) || isPdfFileName(name);
}

/** エントリがプレビュー可能か（PDF ページ または 画像ファイル） */
export function isPreviewableEntry(entry: ZipEntryInfo): boolean {
  return entry.pdfPage != null || isImageFile(entry.name);
}

/** PDF のページ数に対応する合成エントリ配列を生成する（1ページ = 1エントリ）*/
export function buildPdfEntries(pageCount: number): ZipEntryInfo[] {
  return Array.from({ length: pageCount }, (_, i) => ({
    name: `ページ ${i + 1}`,
    size: 0,
    pdfPage: i + 1
  }));
}

/** zip/cbz のエントリファイル名一覧を取得（ディレクトリ・ドットファイル除外） */
export async function getZipEntryNames(file: File): Promise<string[]> {
  const { ZipReader, BlobReader } = await import('@zip.js/zip.js');
  const reader = new ZipReader(new BlobReader(file));
  const entries = await reader.getEntries();
  await reader.close();
  return entries
    .filter((e) => !e.directory && !e.filename.split('/').pop()?.startsWith('.'))
    .map((e) => e.filename);
}

/** Generate a thumbnail data URL from a video file */
export function generateVideoThumbnail(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;
    const url = URL.createObjectURL(file);
    video.src = url;

    video.onloadeddata = () => {
      // Seek to 1 second or 10% of duration, whichever is smaller
      video.currentTime = Math.min(1, video.duration * 0.1);
    };

    video.onseeked = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = Math.min(video.videoWidth, 320);
        canvas.height = Math.round(canvas.width * (video.videoHeight / video.videoWidth));
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.7);
          resolve(dataUrl);
        } else {
          reject(new Error('Canvas context unavailable'));
        }
      } finally {
        URL.revokeObjectURL(url);
      }
    };

    video.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Video load failed'));
    };
  });
}

const VIDEO_EXTENSIONS = new Set(['mp4', 'mkv', 'avi', 'mov', 'wmv', 'webm', 'flv', 'm4v']);
const AUDIO_EXTENSIONS = new Set(['mp3', 'flac', 'wav', 'aac', 'ogg', 'wma', 'm4a', 'opus']);
// ogg は isVideoFile にも含まれるため、isAudioFile では除外する
const AUDIO_ONLY_EXTENSIONS = new Set(['mp3', 'flac', 'wav', 'aac', 'wma', 'm4a', 'opus']);

/** Check if file is an audio file (ogg excluded — treated as video) */
export function isAudioFile(name: string): boolean {
  const ext = name.split('.').pop()?.toLowerCase() || '';
  return AUDIO_ONLY_EXTENSIONS.has(ext);
}

/** アルバムアートのObject URLを返す。なければnull。URLはrevokeObjectURLで解放すること。 */
export async function extractAudioCover(file: File): Promise<string | null> {
  try {
    const { parseBlob } = await import('music-metadata');
    const metadata = await parseBlob(file, { skipCovers: false });
    const pic = metadata.common.picture?.[0];
    if (!pic) return null;
    const blob = new Blob([new Uint8Array(pic.data)], { type: pic.format });
    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
}

/** Get a human-readable type label for a group of files (e.g. "画像", "動画 / 音声") */
export function getFileTypeLabel(files: File[]): string {
  const labels = new Set<string>();
  for (const f of files) {
    const ext = f.name.split('.').pop()?.toLowerCase() || '';
    if (ARCHIVE_EXTENSIONS.has(ext)) labels.add('アーカイブ');
    else if (IMAGE_EXTENSIONS.has(ext)) labels.add('画像');
    else if (VIDEO_EXTENSIONS.has(ext)) labels.add('動画');
    else if (AUDIO_EXTENSIONS.has(ext)) labels.add('音声');
    else labels.add('その他');
  }
  return [...labels].join(' / ');
}

/** Classify a file by its type. File extends { name: string } so real File objects also work. */
export const classifyFile = (file: {
  name: string;
}): 'image' | 'audio_video' | 'archive' | 'other' => {
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  if (AUDIO_VIDEO_EXTENSIONS.has(ext)) return 'audio_video';
  if (IMAGE_EXTENSIONS.has(ext)) return 'image';
  // PDF は単一ファイル・複数ページのコンテナとして archive 扱い
  if (ARCHIVE_EXTENSIONS.has(ext) || ext === 'pdf') return 'archive';
  return 'other';
};
