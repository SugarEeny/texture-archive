/**
 * SVG アイコンのサニタイズ。
 *
 * 正規表現によるブラックリスト方式は必ず漏れるため、fast-xml-parser で構文木にしてから
 * **要素・属性のホワイトリスト**だけを使って組み立て直す。ホワイトリストに無いものは
 * 「知らない = 出力しない」で落ちるので、新しい攻撃ベクタが増えても素通りしない。
 */
import { XMLParser } from 'fast-xml-parser';
import { ELEMENT_BY_LOWER, ATTRIBUTE_BY_LOWER } from './svgWhitelist';

const SVG_NS = 'http://www.w3.org/2000/svg';

// XML の標準実体と数値参照のみ素通りさせ、それ以外の `&` はエスケープする
// （DOCTYPE を落とす以上、独自実体を残すと壊れた SVG になるため）
const KNOWN_ENTITY = /&(?!(?:#\d+|#x[0-9A-Fa-f]+|amp|lt|gt|quot|apos);)/g;

type XmlNode = Record<string, unknown>;

/**
 * SVG 文字列をホワイトリストで再構築する。
 * @returns サニタイズ済み SVG。パースできない / svg ルートが無い場合は null
 */
export function sanitizeSvg(svg: string): string | null {
  // 実体展開はパーサー側で無効化する（XXE・billion laughs の遮断）。
  // 外部実体を含む入力は fast-xml-parser が例外を投げるので、そのまま拒否になる
  const parser = new XMLParser({
    preserveOrder: true,
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    allowBooleanAttributes: true,
    processEntities: false,
    parseTagValue: false,
    parseAttributeValue: false,
    trimValues: false,
    ignoreDeclaration: true,
    ignorePiTags: true
  });

  let parsed: unknown;
  try {
    parsed = parser.parse(svg);
  } catch {
    return null;
  }
  if (!Array.isArray(parsed)) return null;

  for (const node of parsed as XmlNode[]) {
    const tag = tagNameOf(node);
    if (tag === null || canonicalElement(tag) !== 'svg') continue;
    const children = node[tag];
    if (!Array.isArray(children)) continue;
    const out: string[] = [];
    serializeElement('svg', readAttrs(node[':@']), children as XmlNode[], out, true);
    return out.join('');
  }
  return null;
}

/** ノードのタグ名（`:@` は属性なので除く） */
function tagNameOf(node: XmlNode): string | null {
  if (!node || typeof node !== 'object') return null;
  return Object.keys(node).find((k) => k !== ':@') ?? null;
}

function readAttrs(raw: unknown): Record<string, unknown> {
  return raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
}

/** `svg:` 名前空間プレフィックスだけ許容し、ローカル名をホワイトリストと突き合わせる */
function canonicalElement(tag: string): string | null {
  const colon = tag.indexOf(':');
  if (colon >= 0 && tag.slice(0, colon).toLowerCase() !== 'svg') return null;
  const local = colon >= 0 ? tag.slice(colon + 1) : tag;
  return ELEMENT_BY_LOWER.get(local.toLowerCase()) ?? null;
}

function serializeNodes(nodes: XmlNode[], out: string[]): void {
  for (const node of nodes) {
    const tag = tagNameOf(node);
    if (tag === null) continue;
    const value = node[tag];
    if (tag === '#text') {
      if (typeof value === 'string') out.push(escapeXmlText(value));
      continue;
    }
    const canonical = canonicalElement(tag);
    if (canonical === null || !Array.isArray(value)) continue;
    if (canonical === 'style') {
      serializeStyleElement(value as XmlNode[], out);
      continue;
    }
    serializeElement(canonical, readAttrs(node[':@']), value as XmlNode[], out, false);
  }
}

function serializeElement(
  tag: string,
  attrs: Record<string, unknown>,
  children: XmlNode[],
  out: string[],
  isRoot: boolean
): void {
  const attrText = buildAttributes(tag, attrs, isRoot);
  if (children.length === 0) {
    out.push(`<${tag}${attrText}/>`);
    return;
  }
  out.push(`<${tag}${attrText}>`);
  serializeNodes(children, out);
  out.push(`</${tag}>`);
}

/**
 * `<style>` はテキスト全体が CSS なので宣言単位に切り分けられない。
 * 外部読み込み（`url()` / `@import`）やレガシーなコード実行構文を含むものは要素ごと捨てる。
 */
function serializeStyleElement(children: XmlNode[], out: string[]): void {
  const css = children
    .map((c) => (typeof c['#text'] === 'string' ? (c['#text'] as string) : ''))
    .join('');
  if (!css.trim() || !isSafeCss(css)) return;
  out.push(`<style>${escapeXmlText(css)}</style>`);
}

function buildAttributes(tag: string, attrs: Record<string, unknown>, isRoot: boolean): string {
  const parts: string[] = [];
  const seen = new Set<string>();
  let hasXmlns = false;

  for (const [rawName, rawValue] of Object.entries(attrs)) {
    const name = rawName.startsWith('@_') ? rawName.slice(2) : rawName;
    const value =
      rawValue === true ? '' : typeof rawValue === 'string' ? rawValue : String(rawValue);
    const resolved = resolveAttribute(tag, name, value);
    if (resolved === null || seen.has(resolved[0])) continue;
    seen.add(resolved[0]);
    if (resolved[0] === 'xmlns') hasXmlns = true;
    parts.push(` ${resolved[0]}="${escapeXmlAttr(resolved[1])}"`);
  }

  // ルートに名前空間が無いとブラウザが SVG として描画しないため補う
  if (isRoot && !hasXmlns) parts.unshift(` xmlns="${SVG_NS}"`);
  return parts.join('');
}

/** @returns [出力する属性名, 出力する値]。落とす場合は null */
function resolveAttribute(tag: string, name: string, value: string): [string, string] | null {
  const lower = name.toLowerCase();
  // xlink:href は href に寄せる（xmlns:xlink 宣言の有無に依存しない形にするため）
  if (lower === 'href' || lower === 'xlink:href') {
    const href = sanitizeHref(tag, value);
    return href === null ? null : ['href', href];
  }
  const canonical = ATTRIBUTE_BY_LOWER.get(lower);
  if (canonical === undefined) return null;
  if (canonical === 'style') {
    const style = sanitizeStyleAttribute(value);
    return style === null ? null : ['style', style];
  }
  return [canonical, value];
}

/** 同一文書内参照（`#id`）のみ許可。`image` に限り data URI の埋め込み画像も許す */
function sanitizeHref(tag: string, value: string): string | null {
  const v = value.trim();
  if (v.startsWith('#') && !v.includes(':')) return v;
  if (tag === 'image' && /^data:image\/(png|jpe?g|gif|webp);base64,[A-Za-z0-9+/=\s]+$/i.test(v)) {
    return v;
  }
  return null;
}

/** 宣言（`;` 区切り）単位で検査し、危険な宣言だけを捨てる */
function sanitizeStyleAttribute(value: string): string | null {
  const kept = value.split(';').filter((decl) => decl.trim() !== '' && isSafeCss(decl));
  return kept.length > 0 ? kept.join(';') : null;
}

function isSafeCss(css: string): boolean {
  const lower = css.toLowerCase();
  if (
    lower.includes('expression(') ||
    lower.includes('@import') ||
    lower.includes('behavior:') ||
    lower.includes('-moz-binding')
  ) {
    return false;
  }
  for (const m of css.matchAll(/url\(\s*(['"]?)([^'")]*)\1\s*\)/gi)) {
    const target = (m[2] ?? '').trim();
    const sameDocument = target.startsWith('#') && !target.includes(':');
    const embedded = /^data:image\/(png|jpe?g|gif|webp);base64,/i.test(target);
    if (!sameDocument && !embedded) return false;
  }
  return true;
}

function escapeXmlText(text: string): string {
  return text.replace(KNOWN_ENTITY, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeXmlAttr(value: string): string {
  return escapeXmlText(value).replace(/"/g, '&quot;');
}
