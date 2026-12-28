import { detectContainer } from '../video/videoSource';

/**
 * ダウンロード配信用の Content-Type。
 *
 * 既存の `videoMimeType` / `audioMimeType` / `documentMimeType` は種別ごとに
 * 分かれていて未知の拡張子を octet-stream に潰すため、種別をまたぐダウンロードでは
 * 連鎖させられない。ここは全種別を1枚の表にまとめる。
 *
 * `attachment` で落とす前提なので MIME で挙動が変わる場面は少ないが、
 * 端末側のアプリ関連付け（cbz を漫画リーダーに渡す等）に効く。
 */
const MIME_BY_EXT: Record<string, string> = {
  // アーカイブ / 文書
  cbz: 'application/vnd.comicbook+zip',
  zip: 'application/zip',
  pdf: 'application/pdf',
  epub: 'application/epub+zip',
  txt: 'text/plain; charset=utf-8',
  // 動画
  mp4: 'video/mp4',
  m4v: 'video/mp4',
  mov: 'video/quicktime',
  webm: 'video/webm',
  mkv: 'video/x-matroska',
  avi: 'video/x-msvideo',
  wmv: 'video/x-ms-wmv',
  flv: 'video/x-flv',
  // 音声
  mp3: 'audio/mpeg',
  flac: 'audio/flac',
  wav: 'audio/wav',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  ogg: 'audio/ogg',
  opus: 'audio/ogg',
  wma: 'audio/x-ms-wma',
  // 画像
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  gif: 'image/gif',
  webp: 'image/webp',
  avif: 'image/avif',
  bmp: 'image/bmp'
};

/** ファイル名から Content-Type を返す純粋関数（未知は octet-stream） */
export function downloadMimeType(fileName: string): string {
  return MIME_BY_EXT[detectContainer(fileName)] ?? 'application/octet-stream';
}
