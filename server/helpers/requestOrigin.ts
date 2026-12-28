/**
 * リクエストの出所（Origin）と通信方式（HTTP / HTTPS）の判定。純粋関数だけを置く。
 *
 * TRUST_PROXY を設定しない構成（LAN の HTTP と Tailscale serve の HTTPS を両立させる）でも
 * ALLOWED_ORIGIN / COOKIE_SECURE を書かずに動かすために、生のヘッダーから判断する。
 */

/**
 * Origin のホスト（ポート込み）が、届いた Host ヘッダーと同じか。
 *
 * スキームは比べない: HTTPS を終端するプロキシの後ろでは、アプリが見る Host と
 * ブラウザの Origin でスキームが食い違うため。ポートの有無は含めて完全一致を要求する。
 * 'null' / 解析不能 / Host 無しは false。
 */
export function isSameHostOrigin(origin: string, hostHeader: string | undefined): boolean {
  if (!hostHeader) return false;
  let originHost: string;
  try {
    originHost = new URL(origin).host;
  } catch {
    return false;
  }
  if (!originHost) return false;
  return originHost.toLowerCase() === hostHeader.trim().toLowerCase();
}

/** X-Forwarded-Proto が https か。カンマ区切り（多段プロキシ）なら先頭を見る */
export function forwardedProtoIsHttps(header: string | string[] | undefined): boolean {
  const raw = Array.isArray(header) ? header[0] : header;
  if (!raw) return false;
  return raw.split(',')[0].trim().toLowerCase() === 'https';
}

export type CookieSecureMode = 'always' | 'never' | 'auto';

/**
 * COOKIE_SECURE の解釈。
 *
 * true/1 → always、false/0 → never。空・解釈できない値は既定へ倒す
 * （production は auto = HTTPS で来た要求にだけ付ける、それ以外は never）。
 * 打ち間違い（`Flase`）で意図せず Secure が外れないよう、不明値で never にはしない。
 */
export function parseCookieSecureMode(
  raw: string | undefined,
  nodeEnv: string | undefined
): CookieSecureMode {
  const v = raw?.trim().toLowerCase();
  if (v === 'true' || v === '1') return 'always';
  if (v === 'false' || v === '0') return 'never';
  return nodeEnv === 'production' ? 'auto' : 'never';
}
