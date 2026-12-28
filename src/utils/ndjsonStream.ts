/**
 * NDJSON ストリームチャンク分割ユーティリティ。
 * ReadableStream の reader から受け取ったバイト列を行単位に分割し、
 * 途中で切れた行は rest に残して次チャンクと結合する。
 */
export function splitNdjson(buffer: string): { lines: string[]; rest: string } {
  const parts = buffer.split('\n');
  // 末尾要素は次チャンクへ持ち越す（空文字なら次チャンクでそのまま捨てられる）
  const rest = parts.pop() ?? '';
  const lines = parts.filter(Boolean);
  return { lines, rest };
}
