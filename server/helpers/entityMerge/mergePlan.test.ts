// @vitest-environment node
import { describe, it, expect } from 'vitest';
import {
  normalizeMergeName,
  assertNotSelfMerge,
  resolveMergeNaming,
  resolveKeptAliasNames
} from './mergePlan';
import { HttpError } from '../HttpError';

function statusOf(fn: () => void): number {
  try {
    fn();
  } catch (e) {
    return e instanceof HttpError ? e.status : -1;
  }
  return 200;
}

describe('normalizeMergeName', () => {
  it('前後の空白を落とす', () => {
    expect(normalizeMergeName('  いえ  ')).toBe('いえ');
  });

  it('NFD 表記を NFC に揃える', () => {
    const nfc = 'が';
    const nfd = nfc.normalize('NFD');
    expect(nfd).not.toBe(nfc); // 前提: 本当に別文字列であること
    expect(normalizeMergeName(nfd)).toBe(nfc);
  });
});

describe('assertNotSelfMerge', () => {
  it('fromId と toId が同じなら 400', () => {
    expect(statusOf(() => assertNotSelfMerge({ fromId: 1, toId: 1 }))).toBe(400);
  });

  it('fromId と toId が違えば通す', () => {
    expect(statusOf(() => assertNotSelfMerge({ fromId: 1, toId: 2 }))).toBe(200);
  });
});

describe('resolveMergeNaming', () => {
  it("keepName='to' なら to の名前を残し、from の名前を別名にする", () => {
    const plan = resolveMergeNaming({
      from: { name: '田中太郎' },
      to: { name: '田中花子' },
      keepName: 'to'
    });
    expect(plan).toEqual({ finalName: '田中花子', newAliases: ['田中太郎'], sameName: false });
  });

  it("keepName='from' なら from の名前を残し、to の名前を別名にする", () => {
    const plan = resolveMergeNaming({
      from: { name: '田中太郎' },
      to: { name: '田中花子' },
      keepName: 'from'
    });
    expect(plan).toEqual({ finalName: '田中太郎', newAliases: ['田中花子'], sameName: false });
  });

  it('両者の名前が同じ（同名別人の統合）なら別名を足さない（keepName=to）', () => {
    const plan = resolveMergeNaming({
      from: { name: '山田太郎' },
      to: { name: '山田太郎' },
      keepName: 'to'
    });
    expect(plan).toEqual({ finalName: '山田太郎', newAliases: [], sameName: true });
  });

  it('両者の名前が同じなら keepName=from を渡しても別名を足さない（keepName は無視される）', () => {
    const plan = resolveMergeNaming({
      from: { name: '山田太郎' },
      to: { name: '山田太郎' },
      keepName: 'from'
    });
    expect(plan).toEqual({ finalName: '山田太郎', newAliases: [], sameName: true });
  });

  it('表記ゆれ（NFD/NFC）だけの違いは同じ名前として扱う', () => {
    const nfc = 'バラード'.normalize('NFC');
    const nfd = 'バラード'.normalize('NFD');
    expect(nfd).not.toBe(nfc); // 前提: 本当に別文字列であること
    const plan = resolveMergeNaming({ from: { name: nfd }, to: { name: nfc }, keepName: 'to' });
    expect(plan.sameName).toBe(true);
    expect(plan.newAliases).toEqual([]);
    expect(plan.finalName).toBe(nfc);
  });

  it('前後の空白だけの違いも同じ名前として扱う', () => {
    const plan = resolveMergeNaming({
      from: { name: '  丸山  ' },
      to: { name: '丸山' },
      keepName: 'to'
    });
    expect(plan.sameName).toBe(true);
  });
});

describe('resolveKeptAliasNames', () => {
  it('正の名前と同じ候補は除く', () => {
    expect(resolveKeptAliasNames(['A', 'B', 'C'], 'B')).toEqual(['A', 'C']);
  });

  it('重複した候補は 1 件にまとめる', () => {
    expect(resolveKeptAliasNames(['A', 'A', 'B'], 'Z')).toEqual(['A', 'B']);
  });

  it('空文字は除く', () => {
    expect(resolveKeptAliasNames(['A', '', '  '], 'Z')).toEqual(['A']);
  });

  it('NFD 表記の候補は NFC に揃えてから正の名前と比較する', () => {
    const nfc = 'バラード'.normalize('NFC');
    const nfd = 'バラード'.normalize('NFD');
    expect(resolveKeptAliasNames([nfd, 'C'], nfc)).toEqual(['C']);
  });

  it('候補が空なら空配列', () => {
    expect(resolveKeptAliasNames([], 'A')).toEqual([]);
  });
});
