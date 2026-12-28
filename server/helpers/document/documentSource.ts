import { detectContainer } from '../video/videoSource';

// txt は text/plain にすると charset の誤判定（勝手な UTF-8 解釈）を招くため
// octet-stream で返し、クライアント側で文字コード判定・デコードする設計
const MIME_BY_EXTENSION: Record<string, string> = {
  epub: 'application/epub+zip',
  txt: 'application/octet-stream'
};

/** ファイル名から文章ファイルの Content-Type を返す純粋関数（未知は octet-stream） */
export function documentMimeType(fileName: string): string {
  return MIME_BY_EXTENSION[detectContainer(fileName)] ?? 'application/octet-stream';
}
