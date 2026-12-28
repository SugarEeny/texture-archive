/** 1 つのパッケージのフォルダから、ライセンスの全文を読む */
import fs from 'node:fs';
import path from 'node:path';

const LICENSE_FILE = /licen[sc]e|copying|copyright|notice/i;
/** 拡張子が無いか、文書のもの。`license.js` や `license-map.json` を拾わない */
const NOT_TEXT_FILE = /\.(?:[cm]?[jt]sx?|json|map|html|css|ya?ml|gz|br)$/i;
/** README の節がこれより短ければ「MIT」のような名前だけなので、全文とは見なさない */
const MIN_README_SECTION = 200;

/** 前後の空行を落とす。1 行目の字下げは残す（中央寄せの見出しが崩れるため） */
export function trimBlankLines(text: string): string {
  return text.replace(/^\uFEFF?(?:[ \t]*\r?\n)*/, '').trimEnd();
}

/** 中のライセンスのファイル（相対パス）。入れ子のパッケージは別に数えるので下りない */
function findLicenseFiles(dir: string, prefix = ''): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const rel = `${prefix}${e.name}`;
    if (e.isDirectory()) {
      return e.name === 'node_modules' ? [] : findLicenseFiles(path.join(dir, e.name), `${rel}/`);
    }
    return e.isFile() && LICENSE_FILE.test(e.name) && !NOT_TEXT_FILE.test(e.name) ? [rel] : [];
  });
}

/** 直下のものを先に、あとは名前順 */
function compareFiles(a: string, b: string): number {
  return Number(a.includes('/')) - Number(b.includes('/')) || a.localeCompare(b, 'en');
}

/**
 * ライセンスのファイルをすべてつなぐ。奥のフォルダのもの（同梱された他者の部品）も含む。
 * 複数あればファイル名を見出しにし、同じ文面は 1 つにまとめる
 */
export function readLicenseFiles(dir: string): string | null {
  const filesByText = new Map<string, string[]>();
  for (const file of findLicenseFiles(dir).sort(compareFiles)) {
    const text = trimBlankLines(fs.readFileSync(path.join(dir, file), 'utf8'));
    if (text !== '') filesByText.set(text, [...(filesByText.get(text) ?? []), file]);
  }
  if (filesByText.size === 0) return null;
  if (filesByText.size === 1) return [...filesByText.keys()][0];
  return [...filesByText]
    .map(([text, files]) => `===== ${files.join(', ')} =====\n\n${text}`)
    .join('\n\n');
}

/** README の「License」の節。ファイルを置かず、README にだけ全文を書くパッケージがある */
export function readReadmeSection(dir: string): string | null {
  const readme = fs.readdirSync(dir).find((name) => /^readme(?:\.md)?$/i.test(name));
  if (!readme) return null;
  const lines = fs
    .readFileSync(path.join(dir, readme), 'utf8')
    // 下線で書く見出しを # の形にそろえる
    .replace(/^(\S.*)\r?\n=+[ \t]*$/gm, '# $1')
    .replace(/^(\S.*)\r?\n-{3,}[ \t]*$/gm, '## $1')
    .split(/\r?\n/);
  const start = lines.findIndex((l) => /^#+\s*licen[sc](?:e|es|ing)\b/i.test(l));
  if (start < 0) return null;
  const level = lines[start].match(/^#+/)![0].length;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((l) => (l.match(/^(#+)\s/)?.[1].length ?? Infinity) <= level);
  const section = trimBlankLines(rest.slice(0, end < 0 ? undefined : end).join('\n'));
  return section.length >= MIN_README_SECTION ? section : null;
}
