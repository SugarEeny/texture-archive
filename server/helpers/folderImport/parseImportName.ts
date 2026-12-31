import { foldFullwidthAlnum } from '../titleCarryover/titleStem';

/**
 * 採録か作品にある ID を引く。あれば**登録してある表記**を、無ければ null を返す
 * （大文字小文字をどう扱うかは引く側が決める）。
 */
export type ResolveKnownId = (token: string) => string | null;

export interface ParsedImportName {
  /** 読めた外部 ID。桁の多い ID があるので数値にしない */
  externalId: string | null;
  /** known = 採録か作品にある ID / pattern = 形だけで ID とみなした（採録待ちになりうる） */
  idSource: 'known' | 'pattern' | null;
  /** ID らしいものが 2 つ以上あり、どれか決められなかった */
  ambiguousId: boolean;
  /** ID の後ろに付いたページ番号 */
  page: number | null;
  /** 題名。ID と番号だけの名前なら null */
  title: string | null;
  /** 題名の照合に使う名前（先頭が title）。並べ替え番号を外した名前と元の名前の両方を持つ */
  titleCandidates: string[];
}

interface IdSpan {
  id: string;
  start: number;
  end: number;
}

interface Run {
  text: string;
  start: number;
  end: number;
}

/** 記号で区切られた ID（`AB-0001` / `12_345_6`）を既知の ID と突き合わせるときの、つなぐ数の上限 */
const MAX_JOINED_RUNS = 3;

/** カメラ・スキャンの連番や、ページ・巻の番号に付く語。後ろの数字を ID にしない */
const SERIAL_PREFIX =
  /^(?:img|dsc[nf]?|pxl|mvi|vid|mov|pic|scan|page|pg|vol|no|ch|ep|part|track|disc)\d+$/i;

/** 4 桁以下の数字は、並べ替えの番号・巻数・ページ番号と区別が付かない */
const SHORT_NUMBER = /^\d{1,4}$/;

const PAGE_AFTER_ID =
  /^(?:[\s_-]*(?:p|page)?(\d{1,4})|\s*[(（[［]\s*(\d{1,4})\s*[)）\]］])(?:_(?:master|square)\d+)?$/i;

const BRACKETS: Record<string, string> = {
  '[': ']',
  '(': ')',
  '【': '】',
  '（': '）',
  '［': '］',
  '{': '}'
};

/** 先頭の番号のうち、題名の一部とは考えにくいもの（0 埋め・記号の区切り・括弧つき） */
const STRONG_ORDER_PREFIX =
  /^(?:[[(（［]\s*\d{1,3}\s*[\])）］]\s*|\d{1,3}(?:\s*[_-]\s*|[.．、]\s*(?!\d))|0\d{1,2}\s+)/;
/** 空白だけの区切り。`100 の質問` のように、数字で始まる題名のことも多い */
const WEAK_ORDER_PREFIX = /^\d{1,3}\s+/;

const HAS_LETTER = /\p{L}/u;

function alnumRuns(value: string): Run[] {
  return [...value.matchAll(/[A-Za-z0-9]+/g)].map((m) => ({
    text: m[0],
    start: m.index,
    end: m.index + m[0].length
  }));
}

/** `YYYYMMDD`、またはその後ろに時刻（HHmm / HHmmss）が続く形か */
function isDateLike(digits: string): boolean {
  const m = /^((?:19|20)\d{2})(\d{2})(\d{2})(?:\d{4}|\d{6})?$/.exec(digits);
  if (!m) return false;
  const month = Number(m[2]);
  const day = Number(m[3]);
  return month >= 1 && month <= 12 && day >= 1 && day <= 31;
}

function looksLikeId(run: Run, previous: Run | undefined): boolean {
  if (/^\d{6,}$/.test(run.text)) {
    if (isDateLike(run.text)) return false;
    // `20240115_123045` の時刻の側
    return !(run.text.length === 6 && previous !== undefined && isDateLike(previous.text));
  }
  return /^[A-Za-z]{1,4}\d{5,}$/.test(run.text) && !SERIAL_PREFIX.test(run.text);
}

function findKnownIds(value: string, runs: Run[], resolveKnownId: ResolveKnownId): IdSpan[] {
  const found: IdSpan[] = [];
  runs.forEach((first, i) => {
    for (let j = i; j < Math.min(runs.length, i + MAX_JOINED_RUNS); j += 1) {
      if (j > i && !/^[-_]$/.test(value.slice(runs[j - 1].end, runs[j].start))) break;
      const token = value.slice(first.start, runs[j].end);
      if (SHORT_NUMBER.test(token)) continue;
      const id = resolveKnownId(token);
      if (id !== null) found.push({ id, start: first.start, end: runs[j].end });
    }
  });
  // `123456` と `123456-2` の両方が既知なら、長い方が本来の ID
  return found.filter(
    (a) =>
      !found.some((b) => b.start <= a.start && a.end <= b.end && b.end - b.start > a.end - a.start)
  );
}

function findPatternIds(runs: Run[]): IdSpan[] {
  return runs
    .filter((run, i) => looksLikeId(run, runs[i - 1]))
    .map(({ text, start, end }) => ({ id: text, start, end }));
}

/** ID を囲む括弧があれば、括弧ごと取り除けるように範囲を広げる */
function includeBrackets(value: string, span: IdSpan): IdSpan {
  const close = BRACKETS[value[span.start - 1]];
  return close !== undefined && value[span.end] === close
    ? { ...span, start: span.start - 1, end: span.end + 1 }
    : span;
}

/** ID を除いた残りを、ページ番号と題名に分ける */
function splitRest(name: string, span: IdSpan): { page: number | null; title: string | null } {
  const before = name.slice(0, span.start);
  const after = name.slice(span.end);
  const pageMatch = PAGE_AFTER_ID.exec(foldFullwidthAlnum(after));
  const page = pageMatch ? Number(pageMatch[1] ?? pageMatch[2]) : null;
  const title = [before, page === null ? after : '']
    .map((part) => part.replace(/^[\s_-]+|[\s_-]+$/g, ''))
    .filter((part) => part !== '')
    .join(' ');
  return { page, title: HAS_LETTER.test(title) ? title : null };
}

/** 照合に使う名前。先頭が題名として採る方 */
function titleCandidatesOf(title: string): string[] {
  // 全角英数の畳み込みは 1 文字ずつなので、位置は元の名前と一致する
  const folded = foldFullwidthAlnum(title);
  const strong = STRONG_ORDER_PREFIX.exec(folded);
  const prefix = strong ?? WEAK_ORDER_PREFIX.exec(folded);
  if (!prefix) return [title];
  const stripped = title.slice(prefix[0].length).trim();
  if (!HAS_LETTER.test(stripped)) return [title];
  return strong ? [stripped, title] : [title, stripped];
}

/**
 * フォルダ名・ファイル名（**拡張子は外して渡す**）から、外部 ID・ページ番号・題名を読む。
 *
 * 既知の ID（採録か作品にあるもの）を先に当て、無ければ形で読む。読み違えると別の作品に
 * ファイルが混ざるので、迷うものは ID にせず（`ambiguousId`）、人の確認に回す。
 */
export function parseImportName(rawName: string, resolveKnownId: ResolveKnownId): ParsedImportName {
  const name = rawName.normalize('NFC').trim();
  const folded = foldFullwidthAlnum(name);
  const runs = alnumRuns(folded);

  const knownIds = findKnownIds(folded, runs, resolveKnownId);
  const spans = knownIds.length > 0 ? knownIds : findPatternIds(runs);
  const ambiguousId = new Set(spans.map((s) => s.id)).size > 1;

  if (spans.length === 0 || ambiguousId) {
    const titleCandidates = titleCandidatesOf(name);
    return {
      externalId: null,
      idSource: null,
      ambiguousId,
      page: null,
      title: titleCandidates[0],
      titleCandidates
    };
  }

  const { page, title } = splitRest(name, includeBrackets(folded, spans[0]));
  const titleCandidates = title === null ? [] : titleCandidatesOf(title);
  return {
    externalId: spans[0].id,
    idSource: knownIds.length > 0 ? 'known' : 'pattern',
    ambiguousId: false,
    page,
    title: titleCandidates[0] ?? null,
    titleCandidates
  };
}
