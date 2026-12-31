import { extractHostname } from '../../urlDomain';

/** 名前の変わったサイト。古い URL も今の名前へ揃えて比べる */
const X_HOSTS = new Set(['x.com', 'twitter.com', 'mobile.x.com', 'mobile.twitter.com']);

/** X の URL の先頭のうち、利用者名ではないもの */
const X_RESERVED = new Set(['i', 'intent', 'search', 'share', 'home', 'hashtag', 'explore']);

/** 流入元を測るためだけの項目。同じページでも付いたり付かなかったりする */
const TRACKING_PARAM = /^(utm_.*|fbclid|gclid|igsh|igshid|si)$/i;

/**
 * 2 つのプロフィールが**同じ先へリンクしているか**を比べるための鍵。人を指さない URL は null。
 * 保存する URL には使わない（`normalizeLinkUrl` が正）。パスの大文字小文字は、区別するサイトが
 * あるので残す（X だけは区別しないと決まっているので揃える）。
 */
export function linkKeyOf(url: string): string | null {
  const host = extractHostname(url)?.replace(/^www\./, '');
  if (!host) return null;
  const parsed = new URL(url);
  if (X_HOSTS.has(host)) {
    const user = parsed.pathname.split('/')[1]?.toLowerCase() ?? '';
    return user === '' || X_RESERVED.has(user) ? null : `x.com/${user}`;
  }
  const params = new URLSearchParams(
    [...parsed.searchParams].filter(([name]) => !TRACKING_PARAM.test(name))
  ).toString();
  return `${host}${parsed.pathname.replace(/\/+$/, '')}${params === '' ? '' : `?${params}`}`;
}
