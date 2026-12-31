/**
 * 外部リンク URL の正規化とドメイン解決の純粋関数。
 *
 * クリエイター / サークルに登録された SNS 等のリンクから、マスタに登録済みの
 * プラットフォーム（`platform_domains.domain`）を引き当てるための下ごしらえを担う。
 * DB アクセスは呼び出し側の責務で、ここは文字列だけを扱う（副作用なし）。
 */

/**
 * RFC 3986 のスキーム。`https://` を補完すべきかの判定に使う。
 * 素朴な `includes('://')` だと `example.com/a:b` のようなパスを
 * スキーム付きと誤認するため、先頭からのスキーム形にマッチさせる。
 */
const SCHEME_RE = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;

/** リンクとして保存を許すスキーム。javascript: / data: を弾くのが主目的 */
const ALLOWED_PROTOCOLS = new Set(['http:', 'https:']);

/**
 * リンク欄に入力された文字列を絶対 URL へ正規化する。
 *
 * - 前後の空白を除去し、空なら null
 * - スキームが無ければ `https://` を補完する（`example.com/foo` → `https://example.com/foo`）
 * - `http:` / `https:` 以外、およびパースできない文字列は null（＝不正入力）
 *
 * ホスト名は URL の仕様どおり小文字化されるが、パス・クエリの大文字小文字は保たれる。
 *
 * 既知の割り切り: `example.com:8080/foo` のようにスキームを省いた上でポートを書いた
 * 入力はスキーム `example.com:` と解釈されて null になる。曖昧な入力を通すより
 * 弾く（fail-closed）方を選んでいる。ポートが要るなら `https://` を明示する。
 */
export function normalizeLinkUrl(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  const withScheme = SCHEME_RE.test(trimmed) ? trimmed : `https://${trimmed}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    return null;
  }
  if (!ALLOWED_PROTOCOLS.has(url.protocol)) return null;
  if (!url.hostname) return null;
  return url.toString();
}

/**
 * 正規化済み URL からホスト名を取り出す。小文字・末尾のドットなし。
 * パースできなければ null（スキームの無い素の文字列もここでは null）。
 *
 * IP アドレスは判定せずそのまま返す（IPv6 は `[::1]` の角括弧付き）。
 */
export function extractHostname(url: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  const hostname = parsed.hostname.toLowerCase().replace(/\.$/, '');
  return hostname || null;
}

/** IPv4 リテラル（4ラベル全て数字）。ラベル分割の対象外にする */
const IPV4_RE = /^\d{1,3}(\.\d{1,3}){3}$/;

/**
 * ホスト名から「完全一致 → 左から1ラベルずつ削る」候補列を作る。
 * 呼び出し側はこの順に `platform_domains.domain` を引き、最初に当たったものを採る
 * （`creator.example.net` は `example.net` の登録でも拾える）。
 *
 * `www.` 付きの登録も続けて見る。サイトの URL を貼って登録すると `www.example.net` になり、
 * そのままでは人ごとのサブドメイン（`creator.example.net`）を拾えないため。
 * `www.` なしの登録があればそちらが先に当たる。1 ラベル（`net`）には付けない。
 *
 * IP アドレスは分割しない（`168.1.1` を引いても意味が無い）。
 * IPv4 は全ラベルが数字で4つ、IPv6 は `[` 始まりで判定する。
 */
export function domainCandidates(hostname: string): string[] {
  const host = hostname.trim().toLowerCase().replace(/\.$/, '');
  if (!host) return [];
  if (host.startsWith('[') || IPV4_RE.test(host)) return [host];

  const labels = host.split('.');
  // `www.example.org` は自身と親の両方から同じ候補が出るので、重ねない（先に出た順を保つ）
  const candidates = new Set<string>();
  for (let i = 0; i < labels.length; i += 1) {
    const domain = labels.slice(i).join('.');
    candidates.add(domain);
    if (domain.includes('.') && !domain.startsWith('www.')) candidates.add(`www.${domain}`);
  }
  return [...candidates];
}

/**
 * `*.example.net`（すべてのサブドメイン）の書き方を `example.net` へ直す。親の登録だけで
 * サブドメインも判定できるので、`*.` は保存しない。
 * `*.com` のように後ろが 1 ラベルのものは広すぎるので null。先頭以外の `*` は残す（呼び出し側が弾く）。
 */
export function stripWildcard(hostname: string): string | null {
  if (!hostname.startsWith('*.')) return hostname;
  const rest = hostname.slice(2);
  return rest.includes('.') ? rest : null;
}

/** punycode 化後のラベルとして許す文字。`_` 付きや `[` 始まりの IPv6 リテラルは弾く */
const DOMAIN_LABEL_RE = /^[a-z0-9-]+$/;

/**
 * TAB / LF / CR などの制御文字を含むか。
 * `URL` はこれらを黙って除去してしまい（`exa<TAB>mple.com` が `example.com` になる）、
 * 入力とは別物の値が保存されるため、パースの前に弾く。
 * 正規表現に制御文字を直書きすると lint（no-control-regex）に触れるので文字コードで見る。
 */
function hasControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

/**
 * ドメイン入力欄（マスタのプラットフォーム登録）の文字列を正規化する。
 *
 * - URL を丸ごと貼られた場合はホスト名だけを取り出す（`https://example.com/foo` → `example.com`）
 * - 素のホスト名は trim + 小文字化。末尾のドット・先頭末尾のスラッシュを除去
 * - **`www.` は除去しない**（入力したとおりに保存する）。`www.` 付きでも人ごとのサブドメインを
 *   拾えるようにするのは、利用側の `domainCandidates` が担う
 * - 先頭の `*.` は落とす（`stripWildcard`）
 * - ドメインとして成立しない文字列（空 / 空白・制御文字を含む / 空ラベル /
 *   `http`・`https` 以外のスキーム / ポート付き / IPv6 リテラル）は null。
 *   `.` を含まない単一ラベル（`localhost`）と IPv4 リテラルは許可する
 * - 非 ASCII は `URL` の IDNA 変換に委ねて punycode で返す（`日本語.example.jp` →
 *   `xn--wgv71a119e.example.jp`）。`extractHostname` も同じ表現になるので突き合わせられる
 */
export function normalizeDomainInput(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed || hasControlChar(trimmed)) return null;

  const stripped = trimmed.replace(/^\/+/, '').replace(/\/+$/, '');
  const url = normalizeLinkUrl(stripped);
  if (!url) return null;
  const hostname = stripWildcard(extractHostname(url) ?? '');
  if (!hostname) return null;

  const labels = hostname.split('.');
  if (!labels.every((label) => DOMAIN_LABEL_RE.test(label))) return null;
  return hostname;
}
