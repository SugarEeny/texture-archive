/**
 * seed の文章作品（novel）用ファイル生成。青空文庫 txt と EPUB 3 を作る。
 *
 * 読み手（src/utils/document の parseAozora / parseEpub）が実際に読める形に限る。
 * 本文は seed 文字列から決定的に選ぶ（Math.random は使わない）。zip の日時も固定する。
 */
import { ZipArchive } from 'archiver';
import { createRandom, randomInt } from './seedRandom';

export interface DocumentInput {
  title: string;
  author: string;
  seed: string;
}

const FIXED_DATE = new Date('2020-01-01T00:00:00Z');
const CHAPTER_COUNT = 3;
const CHAPTER_TITLES = ['第一章', '第二章', '第三章'];

/** 本文の素材。ルビは青空文庫の ｜漢字《かんじ》 形式 */
const SENTENCES = [
  '｜朝焼け《あさやけ》の空に、薄い雲がゆっくりと流れていた。',
  '誰もいない｜廊下《ろうか》を、靴音だけが静かに響いていく。',
  '机の上には、読みかけの本と冷めた茶が置かれたままだった。',
  '｜遠《とお》い｜記憶《きおく》の底から、ひとつの名前が浮かび上がる。',
  '窓の外では、風が木々を揺らして通り過ぎていった。',
  '｜約束《やくそく》の時間までには、まだ少しだけ余裕がある。',
  '彼女は小さく笑って、手にした｜鍵《かぎ》を握りしめた。',
  '街の灯りがひとつずつ点り、夜が少しずつ深くなる。'
];

function chapterParagraphs(seed: string, chapter: number): string[] {
  const random = createRandom(`${seed}#chapter${chapter}`);
  const paragraphs: string[] = [];
  const count = randomInt(random, 4, 6);
  for (let i = 0; i < count; i++) {
    const sentences: string[] = [];
    const n = randomInt(random, 3, 5);
    for (let j = 0; j < n; j++) {
      sentences.push(SENTENCES[randomInt(random, 0, SENTENCES.length - 1)]);
    }
    paragraphs.push(`\u3000${sentences.join('')}`);
  }
  return paragraphs;
}

/** 青空文庫形式の本文（3 章・大見出し・ルビ・改ページ） */
export function buildAozoraText(input: DocumentInput): string {
  const lines = [input.title, input.author, ''];
  for (let c = 0; c < CHAPTER_COUNT; c++) {
    if (c > 0) lines.push('［＃改ページ］');
    const t = CHAPTER_TITLES[c];
    lines.push(`${t}［＃「${t}」は大見出し］`, '', ...chapterParagraphs(input.seed, c), '');
  }
  return lines.join('\n');
}

const escapeXml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** ｜漢字《かんじ》 を <ruby> に変換（EPUB 用） */
function toRubyHtml(line: string): string {
  return escapeXml(line).replace(/｜([^《]+)《([^》]+)》/g, '<ruby>$1<rt>$2</rt></ruby>');
}

function chapterXhtml(input: DocumentInput, chapter: number): string {
  const body = chapterParagraphs(input.seed, chapter)
    .map((p) => `    <p>${toRubyHtml(p.trim())}</p>`)
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="ja" lang="ja">
  <head><title>${CHAPTER_TITLES[chapter]}</title></head>
  <body>
    <h1>${CHAPTER_TITLES[chapter]}</h1>
${body}
  </body>
</html>
`;
}

function navXhtml(): string {
  const items = CHAPTER_TITLES.map(
    (t, c) => `      <li><a href="chapter${c + 1}.xhtml">${t}</a></li>`
  ).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="ja" lang="ja">
  <head><title>目次</title></head>
  <body>
    <nav epub:type="toc" id="toc">
      <ol>
${items}
      </ol>
    </nav>
  </body>
</html>
`;
}

function opfXml(input: DocumentInput): string {
  const manifest = CHAPTER_TITLES.map(
    (_, c) =>
      `    <item id="c${c + 1}" href="chapter${c + 1}.xhtml" media-type="application/xhtml+xml"/>`
  ).join('\n');
  const spine = CHAPTER_TITLES.map((_, c) => `    <itemref idref="c${c + 1}"/>`).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bookid" xml:lang="ja">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="bookid">urn:seed:${escapeXml(input.seed)}</dc:identifier>
    <dc:title>${escapeXml(input.title)}</dc:title>
    <dc:creator>${escapeXml(input.author)}</dc:creator>
    <dc:language>ja</dc:language>
    <meta property="dcterms:modified">2020-01-01T00:00:00Z</meta>
  </metadata>
  <manifest>
    <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
${manifest}
  </manifest>
  <spine>
${spine}
  </spine>
</package>
`;
}

const CONTAINER_XML = `<?xml version="1.0" encoding="UTF-8"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles>
    <rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/>
  </rootfiles>
</container>
`;

/** EPUB 3（mimetype を先頭に無圧縮、3 章、nav 付き）。同じ入力なら同じバイト列 */
export function buildEpub(input: DocumentInput): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const archive = new ZipArchive({ zlib: { level: 9 } });
    const chunks: Buffer[] = [];
    archive.on('data', (chunk: Buffer) => chunks.push(chunk));
    archive.on('end', () => resolve(Buffer.concat(chunks)));
    archive.on('error', reject);
    const add = (name: string, content: string, store = false) =>
      archive.append(content, { name, date: FIXED_DATE, store });
    add('mimetype', 'application/epub+zip', true);
    add('META-INF/container.xml', CONTAINER_XML);
    add('OEBPS/content.opf', opfXml(input));
    add('OEBPS/nav.xhtml', navXhtml());
    for (let c = 0; c < CHAPTER_COUNT; c++) {
      add(`OEBPS/chapter${c + 1}.xhtml`, chapterXhtml(input, c));
    }
    void archive.finalize();
  });
}
