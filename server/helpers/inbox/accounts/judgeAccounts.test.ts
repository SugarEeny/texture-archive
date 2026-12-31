import { describe, expect, it } from 'vitest';
import { judgeAccounts, type AccountClaim, type AccountRef } from './judgeAccounts';

const fan: AccountRef = { platformId: 1, externalId: 'mizu' };
const pix: AccountRef = { platformId: 2, externalId: '100' };
const nij: AccountRef = { platformId: 3, externalId: '7' };
const site = (from: AccountRef, to: AccountRef): AccountClaim => ({ from, to, basis: 'site' });
const link = (from: AccountRef, to: AccountRef): AccountClaim => ({ from, to, basis: 'link' });
const mapped = (...pairs: [AccountRef, number][]) =>
  pairs.map(([account, creatorId]) => ({ ...account, creatorId }));

describe('judgeAccounts', () => {
  it('サイト自身が示す同一なら、どちら向きでも未対応の側へ付ける', () => {
    expect(judgeAccounts([site(fan, pix)], mapped([pix, 10])).toLink).toEqual([
      { ...fan, creatorId: 10 }
    ]);
    expect(judgeAccounts([site(fan, pix)], mapped([fan, 10])).toLink).toEqual([
      { ...pix, creatorId: 10 }
    ]);
  });

  it('互いのリンクなら付ける。片方だけなら付けず、手がかりとして返す', () => {
    const mutual = judgeAccounts([link(fan, pix), link(pix, fan)], mapped([pix, 10]));
    expect(mutual.toLink).toEqual([{ ...fan, creatorId: 10 }]);

    const oneWay = judgeAccounts([link(fan, pix)], mapped([pix, 10]));
    expect(oneWay.toLink).toEqual([]);
    expect(oneWay.hints).toEqual([{ ...fan, creatorId: 10 }]);
  });

  it('片方だけのリンクは、リンクされた側が未対応でも手がかりにする', () => {
    expect(judgeAccounts([link(fan, pix)], mapped([fan, 10])).hints).toEqual([
      { ...pix, creatorId: 10 }
    ]);
  });

  it('つながりをたどって付ける', () => {
    const { toLink } = judgeAccounts([site(fan, pix), site(nij, pix)], mapped([fan, 10]));
    expect(toLink).toEqual([
      { ...pix, creatorId: 10 },
      { ...nij, creatorId: 10 }
    ]);
  });

  it('どちらも未対応なら何もしない', () => {
    expect(judgeAccounts([site(fan, pix)], [])).toEqual({ toLink: [], hints: [], split: [] });
  });

  it('2 人以上を指すなら付けず、手がかりと、分かれている組として返す', () => {
    const result = judgeAccounts([site(fan, pix), site(nij, pix)], mapped([fan, 20], [pix, 10]));
    expect(result.toLink).toEqual([]);
    expect(result.hints).toEqual([
      { ...nij, creatorId: 10 },
      { ...nij, creatorId: 20 }
    ]);
    expect(result.split).toEqual([
      {
        creatorIds: [10, 20],
        accounts: mapped([fan, 20], [pix, 10]),
        claims: [site(fan, pix), site(nij, pix)]
      }
    ]);
  });

  it('同じ 2 人が別々のつながりで分かれていたら、1 つの組にまとめる', () => {
    const fan2: AccountRef = { platformId: 1, externalId: 'mizu-sub' };
    const nij2: AccountRef = { platformId: 3, externalId: '8' };
    const { split } = judgeAccounts(
      [site(fan, pix), link(fan2, nij2), link(nij2, fan2)],
      mapped([fan, 20], [pix, 10], [fan2, 10], [nij2, 20])
    );
    expect(split).toEqual([
      {
        creatorIds: [10, 20],
        accounts: mapped([fan, 20], [pix, 10], [fan2, 10], [nij2, 20]),
        claims: [site(fan, pix), link(fan2, nij2), link(nij2, fan2)]
      }
    ]);
  });

  it('分かれている組の根拠に、片方だけのリンクは含めない', () => {
    const { split } = judgeAccounts([site(fan, pix), link(fan, nij)], mapped([fan, 20], [pix, 10]));
    expect(split.map((s) => s.claims)).toEqual([[site(fan, pix)]]);
  });

  it('自分自身を指すものは無視する', () => {
    expect(judgeAccounts([site(fan, fan)], mapped([fan, 10]))).toEqual({
      toLink: [],
      hints: [],
      split: []
    });
  });
});
