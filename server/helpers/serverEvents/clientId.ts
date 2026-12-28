import { CLIENT_ID_PATTERN } from './serverEventTypes.js';

/**
 * X-Client-Id ヘッダーの値を検証して小文字の UUID にする。不正・未指定は null（発信元不明）。
 * 重複ヘッダーはカンマ連結で届き、パターンに一致しないので null になる
 */
export function parseClientId(raw: unknown): string | null {
  if (typeof raw !== 'string' || !CLIENT_ID_PATTERN.test(raw)) return null;
  return raw.toLowerCase();
}
