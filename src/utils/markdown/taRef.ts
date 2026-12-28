/**
 * 記事 Markdown 内の `ta:` 参照（同じ家族の作品のファイルだけを指すローカル参照）の
 * パース / 生成 / URL 安全判定。外部ホストの URL は描画しないため、
 * 記事本文から辿れる先はこのモジュールが認めたものだけになる。
 */

/** 参照の種別。page は 1 始まり（配信 API に合わせる）、file は 0 始まり */
export type TaInnerRef = { kind: 'page'; page: number } | { kind: 'file'; fileIndex: number };

/**
 * 参照。短い形（page / file）は家族の本体を指す（記事が子でも本体）。
 * `content` は同じ家族（本体とバリアント）の作品のファイルを指し、家族に居ない ID は解決しない
 * （`ta:content/<作品ID>/file/<n>` / `ta:content/<作品ID>/page/<n>`）
 */
export type TaRef = TaInnerRef | { kind: 'content'; contentId: number; inner: TaInnerRef };

/**
 * 完全一致でのみ受ける。`ta:page/12?x=1` のような装飾を許すと、
 * 解決側が知らないパラメータをそのまま配信 URL へ運んでしまうため。
 */
const TA_REF_PATTERN = /^ta:(page|file)\/(\d+)$/;

/** `ta:content/<作品ID>/(file|page)/<n>`。parseTaRef と同じく完全一致のみ */
const TA_CONTENT_REF_PATTERN = /^ta:content\/(\d+)\/(page|file)\/(\d+)$/;

function buildInner(kind: string, value: number): TaInnerRef | null {
  // 桁溢れした値は範囲検査を素通りしたうえで丸められた別ページを指してしまうので、
  // 安全な整数の範囲を外れた時点で参照そのものを無効にする
  if (!Number.isSafeInteger(value)) return null;
  // page は配信 API の 1 始まりに合わせる。0 は「ページ指定なし」と区別できないため無効
  if (kind === 'page') return value >= 1 ? { kind: 'page', page: value } : null;
  return { kind: 'file', fileIndex: value };
}

function parseContentRef(url: string): TaRef | null {
  const matched = TA_CONTENT_REF_PATTERN.exec(url);
  if (!matched) return null;
  const contentId = Number(matched[1]);
  if (!Number.isSafeInteger(contentId) || contentId < 1) return null;
  const inner = buildInner(matched[2], Number(matched[3]));
  return inner ? { kind: 'content', contentId, inner } : null;
}

/** `ta:page/12` / `ta:file/3` / `ta:content/5/file/0` のみを受ける。それ以外は null */
export function parseTaRef(url: string): TaRef | null {
  const matched = TA_REF_PATTERN.exec(url);
  if (!matched) return parseContentRef(url);
  return buildInner(matched[1], Number(matched[2]));
}

function formatInner(ref: TaInnerRef): string {
  return ref.kind === 'page' ? `page/${ref.page}` : `file/${ref.fileIndex}`;
}

/** 逆変換（エディタの挿入ピッカーが使う） */
export function formatTaRef(ref: TaRef): string {
  if (ref.kind === 'content') return `ta:content/${ref.contentId}/${formatInner(ref.inner)}`;
  return `ta:${formatInner(ref)}`;
}

/**
 * 挿入ピッカーが選んだファイル（`inner`）を参照にする。
 *
 * `refContentId` は**家族の別の作品（バリアント・兄弟・親）を選んだときだけ**渡す。
 * 記事の作品自身を選んだときは渡さない（`undefined`）— 今までどおり短い形
 * （`ta:page/N` / `ta:file/N`）になり、書式が揺れない。
 * サーバー側の `buildTaRefUrl(inner, contentId?)`（`server/helpers/contentArticle/taContentRef.ts`）と同じ形
 */
export function pickerRef(inner: TaInnerRef, refContentId?: number): TaRef {
  return refContentId === undefined ? inner : { kind: 'content', contentId: refContentId, inner };
}

/** alt に紛れると画像構文を壊す文字（`]` は途中で閉じ、改行は段落を分断する） */
const ALT_BREAKING_CHARS = /[\]\r\n]/g;

/** 画像記法を組み立てる。alt はそのまま渡してよい（危険な文字はここで落とす） */
export function buildTaImageMarkdown(ref: TaRef, alt: string): string {
  return `![${alt.replace(ALT_BREAKING_CHARS, '')}](${formatTaRef(ref)})`;
}

/** 相対 URL 以外で描画を許すスキーム */
const SAFE_SCHEMES = new Set(['http', 'https', 'mailto']);

/** スキーム部分の書式（RFC 3986）。ここに合致しなければ相対 URL とみなす */
const SCHEME_PATTERN = /^([a-zA-Z][a-zA-Z0-9+.-]*):/;

/** スキームの途中に差し込まれるとブラウザ側では無視される文字（`java\tscript:` 対策） */
const IGNORED_IN_SCHEME = /[\t\r\n]/g;

/** 先頭の制御文字・空白を落とす。`\x00-\x20` は正規表現に書くと lint に触れるので走査で除く */
function stripLeadingControl(url: string): string {
  let i = 0;
  while (i < url.length && url.charCodeAt(i) <= 0x20) i += 1;
  return url.slice(i);
}

/**
 * react-markdown の urlTransform を自前に差し替えると既定のスキーム検査が消えるので、
 * 危険なスキームはこの関数で弾く。相対 URL と http / https / mailto のみ true
 */
export function isSafeHref(url: string): boolean {
  // ブラウザが URL 解釈時に捨てる文字を先に捨ててから判定する。
  // 判定側だけが素の文字列を見ていると `  javascript:` を相対 URL と誤認する
  const normalized = stripLeadingControl(url.replace(IGNORED_IN_SCHEME, ''));
  const scheme = SCHEME_PATTERN.exec(normalized);
  if (!scheme) return true;
  return SAFE_SCHEMES.has(scheme[1].toLowerCase());
}
