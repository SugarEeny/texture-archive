import { describe, it, expect } from 'vitest';
import {
  normalizeAliasChip,
  addAliasChip,
  removeAliasChip,
  commitPendingAlias,
  isSameAliases,
  isValidPendingAlias
} from './aliasChips';

describe('normalizeAliasChip', () => {
  it('別名はそのまま', () => {
    expect(normalizeAliasChip('さとうたろう')).toBe('さとうたろう');
  });

  it('前後の空白を落とす', () => {
    expect(normalizeAliasChip('  さとうたろう  ')).toBe('さとうたろう');
  });

  it('内部の空白は保持する（別名に空白を含む表記があるため）', () => {
    expect(normalizeAliasChip(' 佐藤  太郎 ')).toBe('佐藤  太郎');
  });

  it('NFD（結合濁点）は NFC へ揃える', () => {
    const nfc = 'バラード';
    const nfd = 'バラード'.normalize('NFD');
    // 前提: NFD リテラルが本当に NFC と別物であること（同じなら以降の検証が無意味になる）
    expect(nfd).not.toBe(nfc);
    expect(normalizeAliasChip(nfd)).toBe(nfc);
  });

  it('空文字と空白だけは null', () => {
    expect(normalizeAliasChip('')).toBeNull();
    expect(normalizeAliasChip('   ')).toBeNull();
  });
});

describe('addAliasChip', () => {
  it('正規化してから末尾に足す', () => {
    expect(addAliasChip(['さとう'], '  たろう  ')).toEqual(['さとう', 'たろう']);
  });

  it('正規化した結果が同じなら増やさない（重複禁止）', () => {
    expect(addAliasChip(['さとう'], ' さとう ')).toEqual(['さとう']);
  });

  it('NFD で入力しても既存の NFC と同じ扱いになる', () => {
    const nfc = 'バラード';
    const nfd = 'バラード'.normalize('NFD');
    expect(nfd).not.toBe(nfc);
    expect(addAliasChip([nfc], nfd)).toEqual([nfc]);
  });

  it('解釈できない入力では増やさない', () => {
    expect(addAliasChip(['さとう'], '   ')).toEqual(['さとう']);
  });
});

describe('removeAliasChip', () => {
  it('指定した別名を消す', () => {
    expect(removeAliasChip(['さとう', 'たろう'], 'さとう')).toEqual(['たろう']);
  });

  it('無い値を指定しても壊れない', () => {
    expect(removeAliasChip(['さとう'], 'じろう')).toEqual(['さとう']);
  });
});

describe('commitPendingAlias', () => {
  it('入力途中の文字列も確定させる（Enter を押し忘れても消えないため）', () => {
    expect(commitPendingAlias(['さとう'], 'たろう')).toEqual(['さとう', 'たろう']);
  });

  it('入力が空なら何も足さない', () => {
    expect(commitPendingAlias(['さとう'], '  ')).toEqual(['さとう']);
  });
});

describe('isSameAliases', () => {
  it('同じ並びの同じ内容なら同じ', () => {
    expect(isSameAliases(['さとう', 'たろう'], ['さとう', 'たろう'])).toBe(true);
  });

  it('件数や内容や並びが違えば違う', () => {
    expect(isSameAliases(['さとう'], [])).toBe(false);
    expect(isSameAliases(['さとう'], ['たろう'])).toBe(false);
    expect(isSameAliases(['さとう', 'たろう'], ['たろう', 'さとう'])).toBe(false);
  });
});

describe('isValidPendingAlias', () => {
  it('未入力は妥当（入力途中でないだけ）', () => {
    expect(isValidPendingAlias('')).toBe(true);
    expect(isValidPendingAlias('   ')).toBe(true);
  });

  it('文字が入っていれば妥当（別名に形式の制約は無い）', () => {
    expect(isValidPendingAlias('たろう')).toBe(true);
  });
});
