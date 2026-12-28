/**
 * ダウンロード時のファイル名を決める。
 *
 * 実体のファイル名をそのまま使うと manga はどれも `content.cbz` になり、
 * 手元に落とした後で区別が付かない。命名はサーバー側に一本化する
 * （クライアントで組み立てると規則が2箇所に散る。`src/utils/contentDisposition.ts` 参照）。
 */

/** パス区切りと Windows の禁止文字、および制御文字 */
// eslint-disable-next-line no-control-regex -- 制御文字の除去そのものが目的
const FORBIDDEN_CHARS = /[/\\:*?"<>|\x00-\x1f]/g;

/** 末尾のドットと空白は Windows がファイル名に使えない */
const TRAILING_JUNK = /[.\s]+$/;

/**
 * 先頭のドットと空白も落とす。Unix で隠しファイルになるのを避けるためと、
 * パス区切りを除去した `../../etc` が `....etc` のような残骸になるのを防ぐため。
 */
const LEADING_JUNK = /^[.\s]+/;

/** 拡張子と zip 内のディレクトリ名が付くので、余裕を持たせた上限にしている */
export const MAX_BASE_NAME_LENGTH = 120;

export function sanitize(value: string): string {
  return value
    .normalize('NFC')
    .replace(FORBIDDEN_CHARS, '')
    .replace(LEADING_JUNK, '')
    .replace(TRAILING_JUNK, '')
    .trim();
}

/**
 * 元の名前（採録の束の宣言に付いていたファイル名）を、ダウンロード・zip 内の名前に使える形へ均す。
 * 均して空になる（`???` など）なら null（呼び出し側が保存名へ倒す）。拡張子が無ければ、
 * ディスク上の保存名の拡張子を足す。長すぎる名前は拡張子を残して切り詰める
 */
export function buildDisplayFileName(
  originalName: string | null | undefined,
  diskFileName: string
): string | null {
  if (!originalName) return null;
  const safe = sanitize(originalName);
  if (!safe) return null;
  const withExt = extensionOf(safe) ? safe : `${safe}${extensionOf(diskFileName)}`;
  const ext = extensionOf(withExt);
  const stem = sanitize(
    withExt.slice(0, withExt.length - ext.length).slice(0, MAX_BASE_NAME_LENGTH)
  );
  return stem ? `${stem}${ext}` : null;
}

/** 同じ名前が既にあれば拡張子の前に ` (2)`・` (3)` … を付けて重ならない名前にする（大文字小文字は同一視） */
export function dedupeFileName(name: string, taken: Set<string>): string {
  const ext = extensionOf(name);
  const stem = ext ? name.slice(0, -ext.length) : name;
  let candidate = name;
  for (let n = 2; taken.has(candidate.toLowerCase()); n++) candidate = `${stem} (${n})${ext}`;
  taken.add(candidate.toLowerCase());
  return candidate;
}

export function buildDownloadBaseName(author: string, title: string, contentId: number): string {
  const safeAuthor = sanitize(author);
  const safeTitle = sanitize(title);
  const composed = safeAuthor ? `[${safeAuthor}] ${safeTitle}` : safeTitle;
  // 切り詰めで末尾に空白やドットが現れ得るので、詰めた後にもう一度均す
  const truncated = sanitize(sanitize(composed).slice(0, MAX_BASE_NAME_LENGTH));
  return truncated || `content-${contentId}`;
}

/**
 * `Content-Disposition` を組み立てる。
 *
 * 日本語タイトルを素の `filename=` に入れても多くのブラウザが読めないため
 * RFC 5987 の `filename*` を併記する。クライアント側のパーサは `filename*` を優先する。
 */
export function buildContentDisposition(fileName: string): string {
  const normalized = fileName.normalize('NFC');
  // HTTP ヘッダは非 ASCII を載せられない（Node が TypeError で弾く）ので、
  // 素の filename= は ASCII に落とした保険にし、実際の名前は filename* で渡す。
  // 引用符が残るとクォートが壊れるので併せて除去する。

  const ascii = normalized.replace(/["\\]/g, '').replace(/[^\x20-\x7e]/g, '_');
  // 日本語だけの名前は「____.cbz」になってしまうので、意味のある文字が残らなければ諦める
  const ext = extensionOf(ascii);
  const stem = ext ? ascii.slice(0, -ext.length) : ascii;
  const fallback = /[^_\s]/.test(stem) ? ascii : `download${ext}`;
  return `attachment; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(normalized)}`;
}

function extensionOf(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  return dot > 0 ? fileName.slice(dot) : '';
}

/**
 * 作家名の解決。フロントの `getAuthorLabel`（src/utils/contentDisplay.ts）と
 * 同じ優先順位（SNS → 定期購読 → 購入の作者 → 出版社）にそろえる。
 *
 * バリアント行は contentPurchase / contentSubscription / contentSocialMedia を
 * どれも持たない（`resolvePlatformType` が 'other' を返す）ので、親から解決する。
 */
export interface AuthorSource {
  contentPurchase?: {
    publisher?: { name: string | null } | null;
    author?: { name: string | null } | null;
  } | null;
  contentSubscription?: { author?: { name: string | null } | null } | null;
  contentSocialMedia?: { author?: { name: string | null } | null } | null;
}

export function resolveAuthorLabel(content: AuthorSource, parent?: AuthorSource): string {
  const own =
    content.contentSocialMedia?.author?.name ??
    content.contentSubscription?.author?.name ??
    content.contentPurchase?.author?.name ??
    content.contentPurchase?.publisher?.name ??
    '';
  if (own) return own;
  return parent ? resolveAuthorLabel(parent) : '';
}
