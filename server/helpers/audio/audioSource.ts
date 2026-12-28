import { detectContainer } from '../video/videoSource';

const MIME_BY_CONTAINER: Record<string, string> = {
  mp3: 'audio/mpeg',
  flac: 'audio/flac',
  wav: 'audio/wav',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  ogg: 'audio/ogg',
  opus: 'audio/ogg',
  wma: 'audio/x-ms-wma'
};

/** ファイル名から音声の Content-Type を返す純粋関数（未知は octet-stream） */
export function audioMimeType(fileName: string): string {
  return MIME_BY_CONTAINER[detectContainer(fileName)] ?? 'application/octet-stream';
}
