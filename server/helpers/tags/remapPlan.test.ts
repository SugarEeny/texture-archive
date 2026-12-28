// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { foldRemapOps, isDescendantOf, validateRemapOps, type RemapOp } from './remapPlan';
import { HttpError } from '../HttpError';

/** 既定値付きの op ファクトリ（テストごとに関心のある項目だけ書けるようにする） */
function op(partial: Partial<RemapOp> & Pick<RemapOp, 'fromTagId' | 'toTagIds'>): RemapOp {
  return { keepAlias: true, extraAliases: [], ...partial };
}

const titles = new Map<number, string>([
  [1, 'A'],
  [2, 'B'],
  [3, 'C'],
  [4, 'D'],
  [5, 'E']
]);

const allIds = new Set([1, 2, 3, 4, 5]);

function statusOf(fn: () => void): number {
  try {
    fn();
  } catch (e) {
    return e instanceof HttpError ? e.status : -1;
  }
  return 200;
}

describe('foldRemapOps', () => {
  it('連鎖が無ければ写像はそのまま通る', () => {
    const [folded] = foldRemapOps([op({ fromTagId: 1, toTagIds: [2] })], titles);
    expect(folded.toTagIds).toEqual([2]);
    expect(folded.fromTitle).toBe('A');
  });

  it('primaryToTagId 未指定なら先頭の引き継ぎ先を主とする', () => {
    const [folded] = foldRemapOps([op({ fromTagId: 1, toTagIds: [2, 3] })], titles);
    expect(folded.primaryToTagId).toBe(2);
  });

  // 畳まないと「B が先に消えて A→B が 404」か「A の付与が B 経由で2回動く」になる。
  // 畳んだ結果は各 op が独立に適用でき、適用順に依存しなくなる
  it('A→B と B→C が同時に来たら A→[C] に畳む', () => {
    const folded = foldRemapOps(
      [op({ fromTagId: 1, toTagIds: [2] }), op({ fromTagId: 2, toTagIds: [3] })],
      titles
    );
    expect(folded[0].toTagIds).toEqual([3]);
    expect(folded[1].toTagIds).toEqual([3]);
  });

  it('1→N の連鎖も畳む（A→[B,C] かつ B→[D,E] なら A→[D,E,C]）', () => {
    const folded = foldRemapOps(
      [op({ fromTagId: 1, toTagIds: [2, 3] }), op({ fromTagId: 2, toTagIds: [4, 5] })],
      titles
    );
    expect(folded[0].toTagIds).toEqual([4, 5, 3]);
  });

  it('畳んだ結果の引き継ぎ先は重複しない', () => {
    const folded = foldRemapOps(
      [op({ fromTagId: 1, toTagIds: [2, 3] }), op({ fromTagId: 2, toTagIds: [3] })],
      titles
    );
    expect(folded[0].toTagIds).toEqual([3]);
  });

  it('primaryToTagId も畳み込み先へ追従する', () => {
    const folded = foldRemapOps(
      [
        op({ fromTagId: 1, toTagIds: [2, 3], primaryToTagId: 2 }),
        op({ fromTagId: 2, toTagIds: [4] })
      ],
      titles
    );
    expect(folded[0].primaryToTagId).toBe(4);
    expect(folded[0].toTagIds).toContain(4);
  });

  it('keepAlias と extraAliases はそのまま持ち越す', () => {
    const [folded] = foldRemapOps(
      [op({ fromTagId: 1, toTagIds: [2], keepAlias: false, extraAliases: ['別名'] })],
      titles
    );
    expect(folded.keepAlias).toBe(false);
    expect(folded.extraAliases).toEqual(['別名']);
  });

  it('2者の循環（A→B, B→A）は 409 で畳めない', () => {
    expect(
      statusOf(() =>
        foldRemapOps(
          [op({ fromTagId: 1, toTagIds: [2] }), op({ fromTagId: 2, toTagIds: [1] })],
          titles
        )
      )
    ).toBe(409);
  });

  it('3者以上の循環（A→B→C→A）も 409', () => {
    expect(
      statusOf(() =>
        foldRemapOps(
          [
            op({ fromTagId: 1, toTagIds: [2] }),
            op({ fromTagId: 2, toTagIds: [3] }),
            op({ fromTagId: 3, toTagIds: [1] })
          ],
          titles
        )
      )
    ).toBe(409);
  });

  it('title が渡されないタグの fromTitle は空文字（存在検証は validate の担当）', () => {
    const [folded] = foldRemapOps([op({ fromTagId: 99, toTagIds: [2] })], titles);
    expect(folded.fromTitle).toBe('');
  });
});

describe('isDescendantOf', () => {
  //  1 ─ 2 ─ 3   /  4（無関係）
  const parents = new Map<number, number | null>([
    [1, null],
    [2, 1],
    [3, 2],
    [4, null]
  ]);

  it('直接の子は子孫', () => {
    expect(isDescendantOf(2, 1, parents)).toBe(true);
  });

  it('孫も子孫', () => {
    expect(isDescendantOf(3, 1, parents)).toBe(true);
  });

  it('無関係なタグは子孫でない', () => {
    expect(isDescendantOf(4, 1, parents)).toBe(false);
  });

  it('自分自身は子孫でない（真の祖先だけを見る）', () => {
    expect(isDescendantOf(1, 1, parents)).toBe(false);
  });

  it('親を持たないタグは子孫でない', () => {
    expect(isDescendantOf(1, 2, parents)).toBe(false);
  });

  // DB 側が壊れて親子が循環していても呼び出し側を巻き込んで固めない
  it('parentMap に循環があっても無限ループしない', () => {
    const looped = new Map<number, number | null>([
      [1, 2],
      [2, 1]
    ]);
    expect(isDescendantOf(1, 99, looped)).toBe(false);
  });
});

describe('validateRemapOps', () => {
  const ctx = { existingTagIds: allIds, titleOf: titles };

  it('正常な写像は素通しする', () => {
    expect(statusOf(() => validateRemapOps([op({ fromTagId: 1, toTagIds: [2, 3] })], ctx))).toBe(
      200
    );
  });

  it('写像が空なら 400', () => {
    expect(statusOf(() => validateRemapOps([], ctx))).toBe(400);
  });

  it('引き継ぎ先が空なら 400', () => {
    expect(statusOf(() => validateRemapOps([op({ fromTagId: 1, toTagIds: [] })], ctx))).toBe(400);
  });

  // 自分自身への redirect（from == to）は解決時に無限ループの種になる
  it('引き継ぎ先に元タグ自身を含めたら 400', () => {
    expect(statusOf(() => validateRemapOps([op({ fromTagId: 1, toTagIds: [1, 2] })], ctx))).toBe(
      400
    );
  });

  it('引き継ぎ先が重複していたら 400', () => {
    expect(statusOf(() => validateRemapOps([op({ fromTagId: 1, toTagIds: [2, 2] })], ctx))).toBe(
      400
    );
  });

  it('primaryToTagId が引き継ぎ先に無ければ 400', () => {
    expect(
      statusOf(() =>
        validateRemapOps([op({ fromTagId: 1, toTagIds: [2, 3], primaryToTagId: 4 })], ctx)
      )
    ).toBe(400);
  });

  it('同一リクエストに同じ元タグが2回出たら 400', () => {
    expect(
      statusOf(() =>
        validateRemapOps(
          [op({ fromTagId: 1, toTagIds: [2] }), op({ fromTagId: 1, toTagIds: [3] })],
          ctx
        )
      )
    ).toBe(400);
  });

  it('別名が trim 後に空なら 400', () => {
    expect(
      statusOf(() =>
        validateRemapOps([op({ fromTagId: 1, toTagIds: [2], extraAliases: ['  '] })], ctx)
      )
    ).toBe(400);
  });

  // NFD 入力（macOS 由来）は見た目が同じでも別文字列なので、正規化した後で重複を見る
  it('別名が NFC 正規化後に重複したら 400', () => {
    const nfc = 'バラード'.normalize('NFC');
    const nfd = 'バラード'.normalize('NFD');
    expect(nfd).not.toBe(nfc); // 前提: 本当に別文字列であること
    expect(
      statusOf(() =>
        validateRemapOps([op({ fromTagId: 1, toTagIds: [2], extraAliases: [nfc, nfd] })], ctx)
      )
    ).toBe(400);
  });

  it('存在しない元タグは 404', () => {
    expect(statusOf(() => validateRemapOps([op({ fromTagId: 99, toTagIds: [2] })], ctx))).toBe(404);
  });

  it('存在しない引き継ぎ先は 404', () => {
    expect(statusOf(() => validateRemapOps([op({ fromTagId: 1, toTagIds: [99] })], ctx))).toBe(404);
  });

  it('写像が循環していたら 409', () => {
    expect(
      statusOf(() =>
        validateRemapOps(
          [op({ fromTagId: 1, toTagIds: [2] }), op({ fromTagId: 2, toTagIds: [1] })],
          ctx
        )
      )
    ).toBe(409);
  });

  // 同じ文字列が Tag.title と TagAlias.name の両方に存在してはならない（schema の不変条件）
  it('別名が操作後も残るタグの title と衝突したら 409', () => {
    expect(
      statusOf(() =>
        validateRemapOps([op({ fromTagId: 1, toTagIds: [2], extraAliases: ['C'] })], ctx)
      )
    ).toBe(409);
  });

  it('消えるタグ自身の title と同じ別名は許す（別名として残すのが目的のため）', () => {
    expect(
      statusOf(() =>
        validateRemapOps([op({ fromTagId: 1, toTagIds: [2], extraAliases: ['A'] })], ctx)
      )
    ).toBe(200);
  });

  it('構文エラーは存在チェックより先に立つ（400 が 404 に化けない）', () => {
    expect(statusOf(() => validateRemapOps([op({ fromTagId: 99, toTagIds: [] })], ctx))).toBe(400);
  });
});
