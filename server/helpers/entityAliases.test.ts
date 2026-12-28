import { describe, it, expect } from 'vitest';
import {
  ALIAS_MAX_LENGTH,
  ALIAS_MAX_COUNT,
  parseAliasInput,
  normalizeAliasList,
  assertAliasesExcludeOwnName
} from './entityAliases';
import { HttpError } from './HttpError';

// Publisher / Series 用の DB を見る関数（assertPublisherNameNotAliased 等）は
// ここではテストしない。DB が要るため、専用 DB を持つ publishers.test.ts / series.test.ts
// のルートテストで間接的に検証する（このファイルは純粋関数のみを扱う）。

/** 投げられた HttpError を取り出す（status を個別に検証するため。entityLinks.test.ts と同じ流儀） */
function catchHttpError(fn: () => unknown): HttpError {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(HttpError);
    return e as HttpError;
  }
  throw new Error('HttpError が投げられなかった');
}

describe('parseAliasInput', () => {
  it('trim して NFC へ正規化する', () => {
    const nfd = 'が'.normalize('NFD');
    const nfc = 'が'.normalize('NFC');
    expect(nfd).not.toBe(nfc);
    expect(parseAliasInput([`  ${nfd}  `])).toEqual([nfc]);
  });

  it('trim 後に空になる要素は捨てる', () => {
    expect(parseAliasInput(['a', '', '   '])).toEqual(['a']);
  });

  it('重複は最初の出現を残して畳み、並びは入力順を保つ', () => {
    expect(parseAliasInput(['b', 'a', 'b', 'c', 'a'])).toEqual(['b', 'a', 'c']);
  });

  it('0件の配列はそのまま空配列を返す', () => {
    expect(parseAliasInput([])).toEqual([]);
  });

  it('配列でない入力は 400', () => {
    const err = catchHttpError(() => parseAliasInput('not-an-array'));
    expect(err.status).toBe(400);
  });

  it('文字列でない要素を含む配列は 400', () => {
    const err = catchHttpError(() => parseAliasInput(['a', 123]));
    expect(err.status).toBe(400);
  });

  it(`${ALIAS_MAX_LENGTH} 文字を超える要素（trim 後）は 400`, () => {
    const tooLong = 'あ'.repeat(ALIAS_MAX_LENGTH + 1);
    const err = catchHttpError(() => parseAliasInput([tooLong]));
    expect(err.status).toBe(400);
  });

  it(`ちょうど ${ALIAS_MAX_LENGTH} 文字は通る`, () => {
    const ok = 'あ'.repeat(ALIAS_MAX_LENGTH);
    expect(parseAliasInput([ok])).toEqual([ok]);
  });

  it('前後の空白を trim してから文字数を数える（trim 前は上限超過でも通る）', () => {
    const padded = `  ${'あ'.repeat(ALIAS_MAX_LENGTH)}  `;
    expect(parseAliasInput([padded])).toEqual(['あ'.repeat(ALIAS_MAX_LENGTH)]);
  });

  it(`${ALIAS_MAX_COUNT} 件を超える配列は 400`, () => {
    const many = Array.from({ length: ALIAS_MAX_COUNT + 1 }, (_, i) => `alias${i}`);
    const err = catchHttpError(() => parseAliasInput(many));
    expect(err.status).toBe(400);
  });

  it(`ちょうど ${ALIAS_MAX_COUNT} 件は通る`, () => {
    const many = Array.from({ length: ALIAS_MAX_COUNT }, (_, i) => `alias${i}`);
    expect(parseAliasInput(many)).toHaveLength(ALIAS_MAX_COUNT);
  });
});

describe('assertAliasesExcludeOwnName', () => {
  it('別名に自分の名前と同じ文字列が含まれると 409', () => {
    const err = catchHttpError(() => assertAliasesExcludeOwnName('太郎', ['花子', '太郎']));
    expect(err.status).toBe(409);
  });

  it('他人の名前・別名と重複していても通る（自分の名前とだけ比較する）', () => {
    expect(() => assertAliasesExcludeOwnName('太郎', ['花子'])).not.toThrow();
  });

  it('別名が空でも通る', () => {
    expect(() => assertAliasesExcludeOwnName('太郎', [])).not.toThrow();
  });
});

// タグの別名（routes/tags/crud.ts）と共有する正規化。タグには件数・文字数の上限を掛けない
describe('normalizeAliasList', () => {
  it('trim + NFC・空要素と重複を除き、入力順を保つ', () => {
    const nfd = 'バラード'.normalize('NFD');
    expect(nfd).not.toBe('バラード');
    expect(normalizeAliasList([' あ ', nfd, '', 'バラード', 'い'])).toEqual([
      'あ',
      'バラード',
      'い'
    ]);
  });

  it('上限は掛けない（101 字・51 件でも通る）', () => {
    const long = 'あ'.repeat(ALIAS_MAX_LENGTH + 1);
    const many = Array.from({ length: ALIAS_MAX_COUNT + 1 }, (_, i) => `別名${i}`);
    expect(normalizeAliasList([long])).toEqual([long]);
    expect(normalizeAliasList(many)).toHaveLength(ALIAS_MAX_COUNT + 1);
  });

  it('文字列の配列でなければ 400', () => {
    expect(() => normalizeAliasList('a')).toThrow(HttpError);
    expect(() => normalizeAliasList(['a', 1])).toThrow(HttpError);
  });
});
