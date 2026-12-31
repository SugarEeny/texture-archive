import path from 'path';
import { foldFullwidthAlnum } from '../titleCarryover/titleStem';
import { importFileStem } from './importFileRules';
import type { ParsedImportName } from './parseImportName';

export interface SameIdFileSet<T> {
  /** 件を分ける名前。いちばん主なものは '' */
  key: string;
  /** バリアントにするときの名前の案。名前からは決まらなければ null */
  label: string | null;
  files: { file: T; page: number | null }[];
}

interface Entry<T> {
  file: T;
  page: number | null;
  /** ID の後ろの、番号を除いた言葉（`文字なし` など）。無ければ '' */
  word: string;
  /** ID の前の言葉 */
  before: string;
  /** 縮小版の印（`master1200`） */
  resized: string;
  ext: string;
}

/** `p0_文字なし` */
const PAGE_THEN_WORD = /^(?:p|page)?(\d{1,4})[\s_-]+(.*\D.*)$/i;
/** `文字なし_1` / `文字なし (1)` */
const WORD_THEN_PAGE = /^(.*?\D)[\s_-]*(?:[(（]\s*|p|page)?(\d{1,4})[)）]?$/i;
/** 後ろの数字がページではなく版を表す言葉 */
const VERSION_WORD = /^(?:.*[\s_-])?(?:v|ver|version|rev|r)\.?$/i;
const RESIZED = /_((?:master|square)\d+)$/i;

const compareNames = (a: string, b: string) =>
  a.localeCompare(b, undefined, { numeric: true }) || (a < b ? -1 : a > b ? 1 : 0);
const trimMarks = (value: string) => value.replace(/^[\s_\-\])）］】}]+|[\s_\-[（(［【{]+$/g, '');

function readWord(rest: string): { page: number | null; word: string } {
  const leading = PAGE_THEN_WORD.exec(rest);
  if (leading) return { page: Number(leading[1]), word: leading[2] };
  const trailing = WORD_THEN_PAGE.exec(rest);
  const word = trailing?.[1].replace(/[\s_-]+$/, '') ?? '';
  if (trailing && word !== '' && !VERSION_WORD.test(word)) {
    return { page: Number(trailing[2]), word };
  }
  return { page: null, word: rest };
}

function readEntry<T extends { relPath: string }>(
  externalId: string,
  file: T,
  parsed: ParsedImportName
): Entry<T> {
  const stem = importFileStem(file.relPath).normalize('NFC').trim();
  // 全角英数の畳み込みは 1 文字ずつなので、位置は元の名前と一致する
  const start = foldFullwidthAlnum(stem).toLowerCase().indexOf(externalId.toLowerCase());
  const base = {
    file,
    before: trimMarks(stem.slice(0, Math.max(start, 0))),
    resized: RESIZED.exec(stem)?.[1] ?? '',
    ext: path.posix.extname(file.relPath).slice(1).toLowerCase()
  };
  if (parsed.page !== null || start < 0) return { ...base, page: parsed.page, word: '' };
  const rest = stem.slice(start + externalId.length).replace(/^[\s_\-\]）］】}]+|[\s_-]+$/g, '');
  return { ...base, ...readWord(rest) };
}

function groupBy<T>(entries: readonly Entry<T>[], keyOf: (entry: Entry<T>) => string) {
  const groups = new Map<string, Entry<T>[]>();
  for (const entry of entries) {
    const key = keyOf(entry);
    const group = groups.get(key);
    if (group) group.push(entry);
    else groups.set(key, [entry]);
  }
  return groups;
}

const hasSamePage = (entries: readonly Entry<unknown>[]) =>
  new Set(entries.map((entry) => entry.page)).size < entries.length;

interface NamedSet<T> {
  label: string | null;
  entries: Entry<T>[];
}

/** 番号の重なりが無くなるまで、見分けの付く違い（印 → 前の言葉 → 拡張子）で順に分ける */
function splitOverlap<T extends { relPath: string }>(
  set: NamedSet<T>,
  keys: readonly ((entry: Entry<T>) => string)[]
): NamedSet<T>[] {
  if (!hasSamePage(set.entries)) return [set];
  const [keyOf, ...rest] = keys;
  if (keyOf === undefined) {
    // 桁だけが違う（`_1` と `_01`）など。1 枚ずつにして、ファイル名をそのまま名前にする
    return set.entries.map((entry) => ({
      label: importFileStem(entry.file.relPath).normalize('NFC'),
      entries: [entry]
    }));
  }
  const groups = [...groupBy(set.entries, keyOf)];
  if (groups.length === 1) return splitOverlap(set, rest);
  return groups.flatMap(([key, entries]) => {
    const label = [set.label, key].filter(Boolean).join(' ') || null;
    return splitOverlap({ label, entries }, rest);
  });
}

/**
 * 同じフォルダにある、同じ ID のファイルを、1 作品のページとして並べられるまとまりに分ける。
 *
 * **番号が重ならなければ分けない**（`_p0.jpg` と `_p1.png` は 1 作品の 2 ページ）。
 * 取り込む直前にも名前だけから組み直すので、大きさや更新日時は使わない。
 */
export function splitSameIdFiles<T extends { relPath: string }>(
  externalId: string,
  files: readonly { file: T; parsed: ParsedImportName }[]
): SameIdFileSet<T>[] {
  const entries = files
    .map(({ file, parsed }) => readEntry(externalId, file, parsed))
    .sort((a, b) => compareNames(a.file.relPath, b.file.relPath));
  const sets = [...groupBy(entries, (entry) => entry.word)]
    .map(([word, group]): NamedSet<T> => ({ label: word || null, entries: group }))
    .flatMap((set) =>
      splitOverlap(set, [(e) => e.resized, (e) => e.before, (e) => e.ext]).map((part) => ({
        ...part,
        hasWord: set.label !== null
      }))
    )
    .sort(
      (a, b) =>
        Number(a.hasWord) - Number(b.hasWord) ||
        b.entries.length - a.entries.length ||
        compareNames(a.label ?? '', b.label ?? '')
    );

  const used = new Set<string>();
  return sets.map(({ label, entries: group }, i) => {
    const name = label ?? 'その他';
    let key = i === 0 ? '' : name;
    for (let n = 2; used.has(key); n += 1) key = `${name} (${n})`;
    used.add(key);
    return { key, label, files: group.map(({ file, page }) => ({ file, page })) };
  });
}
