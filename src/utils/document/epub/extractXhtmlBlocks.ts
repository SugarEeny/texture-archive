// epub の xhtml 1文書を DocBlock[] へ変換する。出版社 CSS・class・style は完全に無視し、
// 構造タグ（p / h1-6 / div / img / ruby / em / strong）のみ解釈する。純関数・DOMParser 使用。

import { IMAGE_PLACEHOLDER, type DocBlock, type DocDecoration, type DocRuby } from '../documentModel';

const HEADING_LEVEL: Record<string, 1 | 2 | 3> = {
  h1: 1,
  h2: 1,
  h3: 2,
  h4: 3,
  h5: 3,
  h6: 3
};
const CONTAINER_TAGS = new Set(['div', 'section', 'article', 'blockquote', 'body']);

interface InlineResult {
  text: string;
  rubies: DocRuby[];
  decorations: DocDecoration[];
}

function collectInline(node: Node, out: InlineResult): void {
  for (const child of Array.from(node.childNodes)) {
    if (child.nodeType === Node.TEXT_NODE) {
      out.text += (child.textContent ?? '').replace(/\s+/g, ' ');
      continue;
    }
    if (!(child instanceof Element)) continue;
    const tag = child.tagName.toLowerCase();
    if (tag === 'rt' || tag === 'rp') continue;
    if (tag === 'ruby') {
      const start = out.text.length;
      const base: InlineResult = { text: '', rubies: [], decorations: [] };
      collectInline(child, base);
      out.text += base.text;
      const rt = child.getElementsByTagName('rt')[0]?.textContent?.trim();
      if (rt) out.rubies.push({ start, end: out.text.length, ruby: rt });
      continue;
    }
    if (tag === 'em' || tag === 'strong' || tag === 'b') {
      const start = out.text.length;
      collectInline(child, out);
      if (out.text.length > start) out.decorations.push({ start, end: out.text.length, kind: 'bold' });
      continue;
    }
    if (tag === 'br') {
      out.text += ' ';
      continue;
    }
    collectInline(child, out);
  }
}

function inlineBlock(
  el: Element,
  type: 'paragraph' | 'heading'
): DocBlock | null {
  const inline: InlineResult = { text: '', rubies: [], decorations: [] };
  collectInline(el, inline);
  const text = inline.text.trim();
  if (text.length === 0) return null;
  // trim で先頭空白が落ちた分ルビ/装飾範囲を補正する
  const shift = inline.text.length - inline.text.trimStart().length;
  const adjust = (r: { start: number; end: number }) => ({
    ...r,
    start: Math.max(0, r.start - shift),
    end: Math.min(text.length, r.end - shift)
  });
  const rubies = inline.rubies.map(adjust).filter((r) => r.end > r.start) as DocRuby[];
  const decorations = inline.decorations.map(adjust).filter((r) => r.end > r.start) as DocDecoration[];

  if (type === 'heading') {
    const level = HEADING_LEVEL[el.tagName.toLowerCase()] ?? 3;
    return { type: 'heading', level, offset: 0, text, rubies, decorations };
  }
  return { type: 'paragraph', offset: 0, text, rubies, decorations };
}

/** zip 内相対パスの `.` / `..` を畳んで正規化する */
function normalizeZipPath(path: string): string {
  const stack: string[] = [];
  for (const seg of path.split('/')) {
    if (seg === '..') stack.pop();
    else if (seg !== '.' && seg !== '') stack.push(seg);
  }
  return stack.join('/');
}

function imageBlock(el: Element, xhtmlDir: string, resolver: Map<string, string>): DocBlock {
  const src = el.getAttribute('src') ?? el.getAttribute('xlink:href') ?? el.getAttribute('href') ?? '';
  const rawPath = xhtmlDir ? `${xhtmlDir}/${src}` : src;
  const imageKey = resolver.get(rawPath) ?? normalizeZipPath(rawPath);
  return {
    type: 'image',
    offset: 0,
    text: IMAGE_PLACEHOLDER,
    imageKey,
    alt: el.getAttribute('alt') ?? '',
    rubies: [],
    decorations: []
  };
}

function walk(node: Node, xhtmlDir: string, resolver: Map<string, string>, out: DocBlock[]): void {
  for (const child of Array.from(node.childNodes)) {
    if (!(child instanceof Element)) continue;
    const tag = child.tagName.toLowerCase();
    if (tag === 'p' || tag === 'li') {
      // <p><img/></p> は epub の挿絵の一般形。段落として捨てず画像ブロックにする
      // （画像 → 残りテキスト（キャプション）の順で出す）
      for (const img of Array.from(child.querySelectorAll('img, image'))) {
        out.push(imageBlock(img, xhtmlDir, resolver));
      }
      const block = inlineBlock(child, 'paragraph');
      if (block) out.push(block);
    } else if (tag in HEADING_LEVEL) {
      const block = inlineBlock(child, 'heading');
      if (block) out.push(block);
    } else if (tag === 'img' || tag === 'image') {
      out.push(imageBlock(child, xhtmlDir, resolver));
    } else if (CONTAINER_TAGS.has(tag) || tag === 'html') {
      const before = out.length;
      walk(child, xhtmlDir, resolver, out);
      // 子ブロックを持たない div 等で地の文がある場合は段落として拾う
      if (out.length === before) {
        const block = inlineBlock(child, 'paragraph');
        if (block) out.push(block);
      }
    }
  }
}

/**
 * XHTML を DOM へ。厳格な XML パースを試し、失敗したら HTML パーサへ退避する。
 * DOMParser は XML パース失敗時に throw せず `<parsererror>` を含む文書を返すため、
 * 検出しないとブラウザのエラーメッセージが「本文」として描画されてしまう。
 * pandoc 製 epub の `<!DOCTYPE html[]>` のように XML 非適合の XHTML は実在する。
 */
function parseXhtmlDoc(xhtml: string): Document {
  // 先頭 BOM は XML 宣言より前に来ると不正扱いになるため落とす
  const source = xhtml.replace(/^\uFEFF/, '');
  const xml = new DOMParser().parseFromString(source, 'application/xhtml+xml');
  if (!xml.querySelector('parsererror')) return xml;
  return new DOMParser().parseFromString(source, 'text/html');
}

/**
 * xhtml 文字列を DocBlock[] へ変換する（offset は 0 起点のローカル値、parseEpub が再ベースする）。
 * resolver は `${xhtmlのディレクトリ}/${img src}` → imageKey の対応表。
 */
export function extractXhtmlBlocks(
  xhtml: string,
  xhtmlPath: string,
  resolver: Map<string, string>
): DocBlock[] {
  const doc = parseXhtmlDoc(xhtml);
  const xhtmlDir = xhtmlPath.includes('/') ? xhtmlPath.slice(0, xhtmlPath.lastIndexOf('/')) : '';
  const collected: DocBlock[] = [];
  walk(doc.documentElement ?? doc, xhtmlDir, resolver, collected);

  let offset = 0;
  for (const block of collected) {
    block.offset = offset;
    offset += block.text.length + 1;
  }
  return collected;
}
