// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { DIFF_MAX_CANDIDATE_PAIRS } from './diffGroupConstants';
import { collectDiffPairCandidates } from './pairCandidates';
import type { FamilyPage } from './types';

/** 64 桁 hex（pHash256 用）を seed から作る。全バイトが同じ値になる単純なパターン */
function hex256(seed: number): string {
  return seed.toString(16).padStart(2, '0').repeat(32);
}

/** hex 文字列の先頭 n ビットを反転する（MSB ファースト） */
function flipBits(hex: string, n: number): string {
  const bytes = hex.match(/.{2}/g)!.map((b) => parseInt(b, 16));
  let remaining = n;
  for (let i = 0; i < bytes.length && remaining > 0; i++) {
    for (let bit = 7; bit >= 0 && remaining > 0; bit--) {
      bytes[i] ^= 1 << bit;
      remaining--;
    }
  }
  return bytes.map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** 縮退しない pHash64（popcount 32/64）。既定はテスト全体で使い回す */
const NORMAL_HASH64 = '4f4f4e4d4decbcb4';
/** 縮退する pHash64（立ちビット 0） */
const DEGENERATE_HASH64 = '0000000000000000';

let nextContentId = 1;

function page(overrides: Partial<FamilyPage> = {}): FamilyPage {
  const id = nextContentId++;
  return {
    contentId: id,
    fileIndex: 0,
    entryIndex: 0,
    memberIndex: 0,
    pHash64: NORMAL_HASH64,
    pHash256: hex256(0),
    width: 1900,
    height: 1069,
    filePath: null,
    fileName: null,
    ...overrides
  };
}

describe('collectDiffPairCandidates', () => {
  it('dHash256 の距離が上限ちょうどなら候補に入る', () => {
    const base = hex256(0);
    const near = flipBits(base, 80);
    const pages = [page({ pHash256: base }), page({ pHash256: near })];
    const { pairs, eligible } = collectDiffPairCandidates(pages);
    expect(eligible).toBe(2);
    expect(pairs).toEqual([{ a: 0, b: 1, distance: 80 }]);
  });

  it('dHash256 の距離が上限を 1 超えたら候補から外れる', () => {
    const base = hex256(0);
    const far = flipBits(base, 81);
    const pages = [page({ pHash256: base }), page({ pHash256: far })];
    const { pairs } = collectDiffPairCandidates(pages);
    expect(pairs).toEqual([]);
  });

  it('縦横比が 5% を超えるペアは距離 0 でも候補にしない', () => {
    const base = hex256(0);
    const pages = [
      page({ pHash256: base, width: 1000, height: 1000 }),
      page({ pHash256: base, width: 2000, height: 1000 })
    ];
    const { pairs } = collectDiffPairCandidates(pages);
    expect(pairs).toEqual([]);
  });

  it('縦横比が 5% 以内なら候補に入る', () => {
    const base = hex256(0);
    const pages = [
      page({ pHash256: base, width: 1000, height: 1000 }),
      page({ pHash256: base, width: 1040, height: 1000 })
    ];
    const { pairs } = collectDiffPairCandidates(pages);
    expect(pairs).toEqual([{ a: 0, b: 1, distance: 0 }]);
  });

  it('width か height が null のページは縦横比検査を飛ばして候補に入る', () => {
    const base = hex256(0);
    const pages = [
      page({ pHash256: base, width: null, height: null }),
      page({ pHash256: base, width: 2000, height: 1000 })
    ];
    const { pairs } = collectDiffPairCandidates(pages);
    expect(pairs).toEqual([{ a: 0, b: 1, distance: 0 }]);
  });

  it('縮退した pHash64 のページは相手が同一ハッシュでも候補にならず、eligible にも数えない', () => {
    const base = hex256(0);
    const pages = [
      page({ pHash256: base, pHash64: DEGENERATE_HASH64 }),
      page({ pHash256: base, pHash64: NORMAL_HASH64 })
    ];
    const { pairs, eligible } = collectDiffPairCandidates(pages);
    expect(pairs).toEqual([]);
    expect(eligible).toBe(1);
  });

  it('pHash256 または pHash64 が空文字のページは落とす（throw しない）', () => {
    const base = hex256(0);
    const pages = [
      page({ pHash256: '', pHash64: NORMAL_HASH64 }),
      page({ pHash256: base, pHash64: '' }),
      page({ pHash256: base, pHash64: NORMAL_HASH64 })
    ];
    expect(() => collectDiffPairCandidates(pages)).not.toThrow();
    const { pairs, eligible } = collectDiffPairCandidates(pages);
    expect(pairs).toEqual([]);
    expect(eligible).toBe(1);
  });

  it('自分自身のペアは作らず、a < b で 1 回だけ返す', () => {
    const base = hex256(0);
    const pages = [page({ pHash256: base }), page({ pHash256: base }), page({ pHash256: base })];
    const { pairs } = collectDiffPairCandidates(pages);
    expect(pairs).toHaveLength(3);
    for (const p of pairs) {
      expect(p.a).toBeLessThan(p.b);
    }
  });

  it('memberIndex が違うページ同士（本体と子）も同じ規則で候補になる', () => {
    const base = hex256(0);
    const pages = [
      page({ pHash256: base, memberIndex: 0 }),
      page({ pHash256: base, memberIndex: 1 })
    ];
    const { pairs } = collectDiffPairCandidates(pages);
    expect(pairs).toEqual([{ a: 0, b: 1, distance: 0 }]);
  });

  it('DIFF_MAX_CANDIDATE_PAIRS を超えたら打ち切り、truncated を立てる', () => {
    // 250 ページ全部同一ハッシュ → C(250,2) = 31,125 対 > 30,000 で切れる
    const base = hex256(0);
    const pages = Array.from({ length: 250 }, () => page({ pHash256: base }));
    const { pairs, truncated } = collectDiffPairCandidates(pages);
    expect(truncated).toBe(true);
    expect(pairs.length).toBe(DIFF_MAX_CANDIDATE_PAIRS);
  });

  describe('較正値（dev.db id 463 の実ハッシュ、2026-09-22 測定）', () => {
    // これらを書き換えるときは diffGroupConstants.ts の JSDoc の測定条件も更新する
    const p27 = page({
      pHash256: 'f074e83668be70feb0bc80fe283f189b10fe94ff00b43932293b2cbb1efd18de',
      pHash64: 'c6c6c7078ec4272f',
      width: 1900,
      height: 1069
    });
    const p28 = page({
      pHash256: 'f034e81a685e705eb05c04de285f0a7b12be167f445c3993319b178b198920a9',
      pHash64: 'c6c7c70786465a4a',
      width: 1900,
      height: 1069
    });
    const p7 = page({
      pHash256: '13041604a734930cd30cd33ccb0ccb0cc30ce30ce30cf32c731c13cc33a5e089',
      pHash64: '0212129292925a18',
      width: 1900,
      height: 1069
    });
    const p11 = page({
      pHash256: '649c4b1c4f1c671d431c431c431c231c271d232c032c2b242b24038621a54203',
      pHash64: '3232921212135b1b',
      width: 1900,
      height: 1070
    });
    const p25 = page({
      pHash256: 'bc3cbc1a3a1e6c3e743e123f524b043e113f921a9259124d164d072f273f0759',
      pHash64: '6667a70706223337',
      width: 1900,
      height: 1070
    });

    it('p27/p28（距離 63・目視で同じ絵の差分）は候補に残る', () => {
      const { pairs } = collectDiffPairCandidates([p27, p28]);
      expect(pairs).toEqual([{ a: 0, b: 1, distance: 63 }]);
    });

    it('p7/p11（距離 79）は候補に残る（後段で落とす役割分担）', () => {
      const { pairs } = collectDiffPairCandidates([p7, p11]);
      expect(pairs).toEqual([{ a: 0, b: 1, distance: 79 }]);
    });

    it('p25/p28（距離 100）は候補にしない', () => {
      const { pairs } = collectDiffPairCandidates([p25, p28]);
      expect(pairs).toEqual([]);
    });
  });
});
