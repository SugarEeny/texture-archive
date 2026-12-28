import { describe, expect, it } from 'vitest';
import { matchPagesByHash } from './imageHashMatch';
import { hashMatchesFor, planByName, type CarryUnit } from './planBookmarkCarry';

/** 基準の 64bit / 256bit ハッシュの下位から n ビットを反転させる */
const flip = (hex: string, n: number): string => {
  const chars = hex.split('');
  for (let i = 0; i < n; i++) {
    const idx = chars.length - 1 - Math.floor(i / 4);
    chars[idx] = (parseInt(chars[idx], 16) ^ (1 << (i % 4))).toString(16);
  }
  return chars.join('');
};
const B64 = '5a5a5a5a5a5a5a5a';
const B256 = '5a'.repeat(32);
const page = (
  name: string,
  n: number,
  d64 = 0,
  d256 = 0,
  o: Partial<CarryUnit> = {}
): CarryUnit => ({
  filePath: 'a.cbz',
  fileName: name,
  fileIndex: 0,
  page: n,
  hash64: flip(B64, d64),
  hash256: flip(B256, d256),
  ...o
});

describe('matchPagesByHash', () => {
  it('dHash64 の距離が 5 以内なら一致し、6 なら一致しない', () => {
    const near = matchPagesByHash([page('o1', 1)], [page('n1', 1, 5, 5)]);
    expect(near.get('e:o1')?.fileName).toBe('n1');
    expect(matchPagesByHash([page('o1', 1)], [page('n1', 1, 6, 6)]).size).toBe(0);
  });

  it('dHash256 が同点の候補しか無ければ不成立', () => {
    const r = matchPagesByHash([page('o1', 1)], [page('n1', 1, 1, 2), page('n2', 2, 2, 2)]);
    expect(r.size).toBe(0);
  });

  it('縮退したハッシュは照合から外す', () => {
    const z = (n: string) => page(n, 1, 0, 0, { hash64: '0'.repeat(16) });
    expect(matchPagesByHash([z('o1')], [z('n1')]).size).toBe(0);
  });

  it('ハッシュが無い単位は照合しない', () => {
    const r = matchPagesByHash([page('o1', 1, 0, 0, { hash64: null })], [page('n1', 1)]);
    expect(r.size).toBe(0);
  });

  it('元の絵と差分が両方ある時は元の絵が新しい絵を取る（差分は取れない）', () => {
    const r = matchPagesByHash(
      [page('orig', 1, 0, 0), page('diff', 2, 3, 30)],
      [page('n1', 1, 0, 0)]
    );
    expect(r.get('e:orig')?.fileName).toBe('n1');
    expect(r.has('e:diff')).toBe(false);
  });

  it('元の絵が消えて差分だけ残る時も、条件を満たせば差分へ移る', () => {
    const r = matchPagesByHash([page('orig', 1, 0, 0)], [page('n1', 1, 4, 40)]);
    expect(r.get('e:orig')?.fileName).toBe('n1');
  });

  it('貪欲: 取られた先は次点へ回り、距離の小さい旧ページから確定する', () => {
    const n1 = page('n1', 1, 0, 0);
    const n2 = page('n2', 2, 2, 9);
    const r = matchPagesByHash([page('oA', 1, 1, 4), page('oB', 2, 0, 1)], [n1, n2]);
    expect(r.get('e:oB')).toBe(n1);
    expect(r.get('e:oA')).toBe(n2);
  });

  it('新しい単位 1 つには 1 つしか割り当てない', () => {
    const r = matchPagesByHash([page('oA', 1, 0, 2), page('oB', 2, 0, 5)], [page('n1', 1)]);
    expect(r.size).toBe(1);
    expect(r.has('e:oA')).toBe(true);
  });
});

describe('hashMatchesFor', () => {
  const bm = (id: number, name: string) => ({
    id,
    userId: 'me',
    kind: 'page',
    fileIndex: 0,
    positionStart: 1,
    positionEnd: null,
    filePath: 'a.cbz',
    fileName: name,
    comment: null
  });
  const base = (oldUnits: CarryUnit[], newUnits: CarryUnit[], names: string[]) => ({
    mode: 'page' as const,
    contentId: 1,
    bookmarks: names.map((n, i) => bm(i + 1, n)),
    oldUnits,
    newUnits,
    oldFileCount: 1,
    newFileCount: 1
  });

  it('名前で取られた先を除いて照合し、ブックマークへ引き直す', () => {
    const input = base(
      [page('o1', 1), page('o2', 2, 0, 0, { hash64: null })],
      [page('n1', 1), page('keep', 2, 0, 0)],
      ['o1', 'o2']
    );
    input.newUnits[1].fileName = 'o2';
    const byName = planByName(input);
    const pm = matchPagesByHash(
      input.oldUnits.filter((u) => u.fileName === 'o1'),
      byName.unclaimedNewUnits
    );
    const { hashMatches, reasons } = hashMatchesFor(input, byName, pm);
    expect(byName.matched.has(2)).toBe(true);
    expect(hashMatches.get(1)?.fileName).toBe('n1');
    expect(reasons.size).toBe(0);
  });

  it('当たらない理由を no_hash / hash_unmatched / no_counterpart に分ける', () => {
    const input = base(
      [page('a', 1, 0, 0, { hash64: null }), page('b', 2, 0, 0)],
      [page('far', 1, 12, 60)],
      ['a', 'b']
    );
    const byName = planByName(input);
    const r1 = hashMatchesFor(input, byName, new Map());
    expect(r1.reasons.get(1)).toBe('no_hash');
    expect(r1.reasons.get(2)).toBe('hash_unmatched');
    const empty = { ...input, newUnits: [] };
    const r2 = hashMatchesFor(empty, planByName(empty), new Map());
    expect(r2.reasons.get(2)).toBe('no_counterpart');
  });
});
