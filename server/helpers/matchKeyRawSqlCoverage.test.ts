// @vitest-environment node
/**
 * 照合キー列（title_key / name_key / name_reading_key）を持つ 10 テーブルへの生 SQL の網羅テスト（静的）。
 *
 * `$executeRaw` / `$queryRaw` の INSERT / UPDATE は Prisma の `$extends`（matchKeyColumns.ts）を通らず、
 * キー列が NULL のまま残る。元の列（title / name / name_reading）を書く生 SQL は、必ずキー列にも触れること。
 * 書き忘れは起動時の照合し直しで直るが、直るまで検索から漏れるため、ここで機械的に止める。
 */
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

const TABLES = [
  'contents',
  'creators',
  'creator_aliases',
  'publishers',
  'publisher_aliases',
  'series',
  'series_aliases',
  'tags',
  'tag_aliases',
  'platforms'
];
const TABLE_ALT = TABLES.join('|');
const serverRoot = path.resolve(__dirname, '..');

function listSources(dir: string): string[] {
  const out: string[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name === 'node_modules' || e.name === 'test') continue;
      out.push(...listSources(p));
    } else if (e.name.endsWith('.ts') && !e.name.endsWith('.test.ts')) {
      out.push(p);
    }
  }
  return out;
}

/** 文の範囲は、マッチ位置から次のバッククォート（テンプレートリテラルの終端）または `;` まで */
const INSERT_RE = new RegExp(`INSERT\\s+(?:OR\\s+\\w+\\s+)?INTO\\s+(${TABLE_ALT})\\b[^\`;]*`, 'gi');
const REPLACE_RE = new RegExp(`REPLACE\\s+INTO\\s+(${TABLE_ALT})\\b[^\`;]*`, 'gi');
/** UPDATE は SET 句（WHERE / FROM の手前まで）に元の列があるものだけを対象にする */
const UPDATE_RE = new RegExp(
  `UPDATE\\s+(?:OR\\s+\\w+\\s+)?(${TABLE_ALT})\\s+SET\\s+((?:(?!\\bWHERE\\b|\\bFROM\\b)[^\`;])*)`,
  'gi'
);
/** 元の列とキー列の対応。元の列を書く文は、対応するキー列にも触れること */
const PAIRS: ReadonlyArray<{ source: string; key: string }> = [
  { source: 'title', key: 'title_key' },
  { source: 'name', key: 'name_key' },
  { source: 'name_reading', key: 'name_reading_key' }
];
const sourceRe = (c: string) => new RegExp(`(?:^|[\\s,])${c}\\s*=`, 'i');
const keyRe = (c: string) => new RegExp(`\\b${c}\\b`, 'i');
const SOURCE_IN_SET = new RegExp(
  `(?:^|[\\s,])(?:${PAIRS.map((p) => p.source).join('|')})\\s*=`,
  'i'
);
/**
 * 文が十分にキー列へ触れているか。
 * UPDATE: SET 句に出てくる元の列ごとに、対応するキー列が要る。
 * INSERT / REPLACE: どれかのキー列が要り、加えて元の列が name_reading ならその分も要る。
 */
function touchesKeys(text: string, isUpdate: boolean): boolean {
  if (isUpdate) {
    return PAIRS.every(({ source, key }) => !sourceRe(source).test(text) || keyRe(key).test(text));
  }
  const anyKey = PAIRS.some(({ key }) => keyRe(key).test(text));
  const reading = PAIRS.find((p) => p.source === 'name_reading');
  const readingOk = !reading || !/\bname_reading\b/i.test(text) || keyRe(reading.key).test(text);
  return anyKey && readingOk;
}

function findViolations(): string[] {
  const bad: string[] = [];
  for (const file of listSources(serverRoot)) {
    const text = fs.readFileSync(file, 'utf8');
    const rel = path.relative(serverRoot, file);
    const check = (m: RegExpMatchArray, needsSource: boolean) => {
      if (needsSource && !SOURCE_IN_SET.test(m[2] ?? '')) return;
      if (touchesKeys(needsSource ? (m[2] ?? '') : m[0], needsSource)) return;
      const line = text.slice(0, m.index).split('\n').length;
      bad.push(`${rel}:${line} ${m[0].replace(/\s+/g, ' ').slice(0, 80)}`);
    };
    for (const m of text.matchAll(INSERT_RE)) check(m, false);
    for (const m of text.matchAll(REPLACE_RE)) check(m, false);
    for (const m of text.matchAll(UPDATE_RE)) check(m, true);
  }
  return bad;
}

describe('照合キーの生 SQL 網羅', () => {
  it('キー列を持つテーブルへの生 SQL の書き込みは、キー列にも触れる', () => {
    expect(findViolations()).toEqual([]);
  });

  it('検出器自体が動く（キー列を書かない INSERT / UPDATE を拾う）', () => {
    const sample = 'INSERT OR IGNORE INTO tag_aliases (name, tag_id) VALUES (1, 2)`';
    expect(sample.match(INSERT_RE)).not.toBeNull();
    const up = 'UPDATE creators SET name = 1 WHERE id = 2';
    const m = [...up.matchAll(UPDATE_RE)][0];
    expect(m && SOURCE_IN_SET.test(m[2] ?? '')).toBe(true);
    const rd = [...'UPDATE publishers SET name_reading = 1 WHERE id = 2'.matchAll(UPDATE_RE)][0];
    expect(rd && SOURCE_IN_SET.test(rd[2] ?? '')).toBe(true);
    expect(rd && touchesKeys(rd[2] ?? '', true)).toBe(false);
    const rdOk = 'name_reading = 1, name_reading_key = 2';
    expect(touchesKeys(rdOk, true)).toBe(true);
    expect(touchesKeys('name = 1, name_key = 2', true)).toBe(true);
    const safe = [...'UPDATE contents SET accessed_at = 1 WHERE name = 2'.matchAll(UPDATE_RE)][0];
    expect(safe && SOURCE_IN_SET.test(safe[2] ?? '')).toBe(false);
  });
});
