import { normalizeLinkUrl } from '../urlDomain';

/** 流入元の計測用で、指すページを変えないクエリ */
const TRACKING_PARAM_RE = /^utm_/i;

/**
 * 「同じページを指すか」を比べるための鍵。URL として不正なら null。
 *
 * スキーム・`www.`・末尾の `/`・`#...`・`utm_*` の違いを無視し、残りのクエリは並べ替える。
 * 比較専用で、保存や表示には使わない（パスの大文字小文字は区別するサイトがあるので保つ）。
 */
export function relationUrlKey(input: string): string | null {
  const normalized = normalizeLinkUrl(input);
  if (!normalized) return null;
  const url = new URL(normalized);
  const host = url.host.replace(/^www\./, '');
  const path = url.pathname.replace(/\/+$/, '');
  const params = new URLSearchParams(
    [...url.searchParams].filter(([name]) => !TRACKING_PARAM_RE.test(name))
  );
  params.sort();
  const query = params.toString();
  return `${host}${path}${query ? `?${query}` : ''}`;
}
