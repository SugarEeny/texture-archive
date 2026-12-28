import { describe, expect, it } from 'vitest';
import { BOOKMARK_CARRY_ITEMS_LIMIT } from './bookmarkCarryTypes';
import {
  finishPlan,
  planByName,
  unitKey,
  type CarryBookmark,
  type CarryInput,
  type CarryUnit
} from './planBookmarkCarry';

const bm = (o: Partial<CarryBookmark> & { id: number }): CarryBookmark => ({
  userId: 'me',
  kind: 'page',
  fileIndex: 0,
  positionStart: 1,
  positionEnd: null,
  filePath: 'a.cbz',
  fileName: null,
  comment: null,
  ...o
});
const unit = (o: Partial<CarryUnit>): CarryUnit => ({
  filePath: null,
  fileName: null,
  fileIndex: 0,
  page: null,
  ...o
});
const entry = (name: string, page: number): CarryUnit =>
  unit({ filePath: 'a.cbz', fileName: name, page });
const file = (path: string, idx = 0): CarryUnit => unit({ filePath: path, fileIndex: idx });

const input = (o: Partial<CarryInput>): CarryInput => ({
  mode: 'page',
  contentId: 10,
  bookmarks: [],
  oldUnits: [],
  newUnits: [],
  oldFileCount: 1,
  newFileCount: 1,
  ...o
});
const run = (i: CarryInput, hash = new Map<number, CarryUnit>(), self = 'me') =>
  finishPlan(i, planByName(i), hash, self);

describe('unitKey', () => {
  it('page はエントリ名優先・無ければファイル名、file はファイル名、無ければ null', () => {
    expect(unitKey('page', { filePath: 'a.cbz', fileName: 'x.png' })).toBe('e:x.png');
    expect(unitKey('page', { filePath: 'x.png', fileName: null })).toBe('p:x.png');
    expect(unitKey('file', { filePath: 'x.mp4', fileName: null })).toBe('f:x.mp4');
    expect(unitKey('file', { filePath: null, fileName: null })).toBeNull();
    expect(unitKey('page', { filePath: null, fileName: null })).toBeNull();
  });
});

describe('page モード', () => {
  const mk = (bookmarks: CarryBookmark[], newUnits: CarryUnit[], extra: Partial<CarryInput> = {}) =>
    input({ bookmarks, newUnits, ...extra });

  it('ページの並び替えをエントリ名で追従する', () => {
    const i = mk(
      [bm({ id: 1, positionStart: 1, fileName: 'a.png' })],
      [entry('b.png', 1), entry('a.png', 2)]
    );
    const { updates, deletes } = run(i);
    expect(updates).toEqual([
      { id: 1, fileIndex: 0, positionStart: 2, filePath: 'a.cbz', fileName: 'a.png' }
    ]);
    expect(deletes).toEqual([]);
  });

  it('消えたページは削除（no_counterpart）', () => {
    const i = mk([bm({ id: 1, fileName: 'gone.png' })], [entry('b.png', 1)]);
    const { deletes, result } = run(i);
    expect(deletes).toEqual([1]);
    expect(result.deletedItems[0]).toMatchObject({
      bookmarkId: 1,
      outcome: 'delete',
      reason: 'no_counterpart'
    });
  });

  it('keptMap が名前より優先され reason は kept', () => {
    const i = mk([bm({ id: 1, fileName: 'a.png' })], [entry('a.png', 1), entry('a2.png', 2)], {
      keptMap: new Map([['e:a.png', 'e:a2.png']])
    });
    const by = planByName(i);
    expect(by.matched.get(1)).toMatchObject({ reason: 'kept', unit: { fileName: 'a2.png' } });
    expect(by.unclaimedNewUnits.map((u) => u.fileName)).toEqual(['a.png']);
  });

  it('残したページはハッシュ照合の相手にしない（消したページが似た絵の残したページへ移らない）', () => {
    const i = mk(
      [bm({ id: 1, fileName: 'gone.png' })],
      [entry('keep.png', 1), entry('new.png', 2)],
      {
        keptMap: new Map([['e:keep.png', 'e:keep.png']])
      }
    );
    expect(planByName(i).unclaimedNewUnits.map((u) => u.fileName)).toEqual(['new.png']);
  });

  it('image（ファイル並び）は filePath で追従し fileIndex も更新', () => {
    const i = mk(
      [bm({ id: 1, fileIndex: 0, positionStart: 1, filePath: 'p1.jpg' })],
      [
        unit({ filePath: 'p0.jpg', fileIndex: 0, page: 1 }),
        unit({ filePath: 'p1.jpg', fileIndex: 1, page: 2 })
      ]
    );
    expect(run(i).updates).toEqual([
      { id: 1, fileIndex: 1, positionStart: 2, filePath: 'p1.jpg', fileName: null }
    ]);
  });

  it('1 対 1 は使わない（名前違いは削除）', () => {
    const i = mk([bm({ id: 1, fileName: 'a.png' })], [entry('z.png', 1)]);
    expect(run(i).deletes).toEqual([1]);
  });

  it('アンカー無しは削除（no_anchor）', () => {
    const i = mk([bm({ id: 1, filePath: null, fileName: null })], [entry('a.png', 1)]);
    const { deletes, result } = run(i);
    expect(deletes).toEqual([1]);
    expect(result.deletedItems[0].reason).toBe('no_anchor');
  });

  it('同じ旧単位の複数ブックマークは同じ先へ', () => {
    const i = mk(
      [bm({ id: 1, fileName: 'a.png' }), bm({ id: 2, fileName: 'a.png', userId: 'other' })],
      [entry('a.png', 5)]
    );
    expect(run(i).updates.map((u) => [u.id, u.positionStart])).toEqual([
      [1, 5],
      [2, 5]
    ]);
  });
});

describe('file モード', () => {
  const mk = (bookmarks: CarryBookmark[], newUnits: CarryUnit[], extra: Partial<CarryInput> = {}) =>
    input({
      mode: 'file',
      bookmarks,
      newUnits,
      newFileCount: newUnits.length,
      oldFileCount: 3,
      ...extra
    });
  const vb = (o: Partial<CarryBookmark> & { id: number }) =>
    bm({ kind: 'video', positionStart: 5000, positionEnd: 9000, ...o });

  it('video の fileIndex ずれを名前で追従し位置は保つ', () => {
    const i = mk(
      [vb({ id: 1, fileIndex: 1, filePath: 'b.mp4' })],
      [file('a.mp4', 0), file('c.mp4', 1), file('b.mp4', 2)]
    );
    expect(run(i).updates).toEqual([
      { id: 1, fileIndex: 2, positionStart: 5000, filePath: 'b.mp4', fileName: null }
    ]);
  });

  it('名前が同じで位置も同じなら updates に出さない', () => {
    const i = mk(
      [vb({ id: 1, fileIndex: 0, filePath: 'a.mp4' })],
      [file('a.mp4', 0), file('b.mp4', 1)]
    );
    const r = run(i);
    expect(r.updates).toEqual([]);
    expect(r.deletes).toEqual([]);
  });

  it('1 対 1 は名前違いでも残る（single_file）', () => {
    const i = mk(
      [bm({ id: 1, kind: 'audio', filePath: 'old.mp3', positionStart: 99999 })],
      [file('new.mp3')],
      {
        oldFileCount: 1
      }
    );
    const r = run(i);
    expect(r.updates).toEqual([
      { id: 1, fileIndex: 0, positionStart: 99999, filePath: 'new.mp3', fileName: null }
    ]);
    expect(r.result.carried.singleFile).toBe(1);
    expect(r.result.carriedItems[0].reason).toBe('single_file');
  });

  it('PDF も 1 対 1 で残り、kind=file（位置 0）も保つ', () => {
    const i = mk(
      [
        bm({ id: 1, kind: 'file', filePath: 'o.pdf', positionStart: 0 }),
        bm({ id: 2, filePath: 'o.pdf', positionStart: 7 })
      ],
      [file('n.pdf')],
      { oldFileCount: 1 }
    );
    expect(run(i).updates.map((u) => [u.id, u.positionStart])).toEqual([
      [1, 0],
      [2, 7]
    ]);
  });

  it('複数ファイルで名前違いは削除', () => {
    const i = mk([vb({ id: 1, filePath: 'x.mp4' })], [file('a.mp4', 0), file('b.mp4', 1)]);
    expect(run(i).deletes).toEqual([1]);
  });

  it('新が 1 でも旧が複数なら 1 対 1 は使わない', () => {
    const i = mk([vb({ id: 1, filePath: 'x.mp4' })], [file('a.mp4')]);
    expect(run(i).deletes).toEqual([1]);
  });

  it('範囲外の位置も名前が当たれば残す', () => {
    const i = mk(
      [vb({ id: 1, filePath: 'a.mp4', positionStart: 99_999_999 })],
      [file('a.mp4', 0), file('b.mp4', 1)]
    );
    expect(run(i).deletes).toEqual([]);
  });

  it('旧単位が見つからなくても名前で当たれば移す', () => {
    const i = mk(
      [vb({ id: 1, fileIndex: 42, filePath: 'a.mp4' })],
      [file('a.mp4', 0), file('b.mp4', 1)]
    );
    expect(run(i).updates[0]).toMatchObject({ fileIndex: 0, filePath: 'a.mp4' });
  });

  it('filePath が無く fileName だけなら fileIndex で旧単位を引く', () => {
    const i = mk(
      [vb({ id: 1, fileIndex: 1, filePath: null, fileName: 'legacy' })],
      [file('b.mp4', 0), file('a.mp4', 1)],
      { oldUnits: [file('a.mp4', 0), file('b.mp4', 1)] }
    );
    expect(run(i).updates[0]).toMatchObject({ id: 1, fileIndex: 0, filePath: 'b.mp4' });
  });

  it('アンカー無しは 1 対 1 でも削除', () => {
    const i = mk([bm({ id: 1, filePath: null, fileName: null })], [file('n.mp3')], {
      oldFileCount: 1
    });
    const r = run(i);
    expect(r.deletes).toEqual([1]);
    expect(r.result.deletedItems[0].reason).toBe('no_anchor');
  });

  it('kept も file モードで効く', () => {
    const i = mk([vb({ id: 1, filePath: 'a.mp4' })], [file('a2.mp4', 0), file('b.mp4', 1)], {
      keptMap: new Map([['f:a.mp4', 'f:a2.mp4']])
    });
    expect(planByName(i).matched.get(1)?.reason).toBe('kept');
  });
});

describe('finishPlan の振り分け', () => {
  it('hashMatches のものは削除せず hash に数える', () => {
    const i = input({
      bookmarks: [bm({ id: 1, fileName: 'old.png' })],
      newUnits: [entry('new.png', 3)]
    });
    const r = run(i, new Map([[1, entry('new.png', 3)]]));
    expect(r.deletes).toEqual([]);
    expect(r.result.carried.hash).toBe(1);
    expect(r.updates[0]).toMatchObject({ positionStart: 3 });
  });

  it('自分は items に、他人は件数だけ', () => {
    const i = input({
      bookmarks: [
        bm({ id: 1, fileName: 'gone.png' }),
        bm({ id: 2, fileName: 'gone.png', userId: 'other' }),
        bm({ id: 3, fileName: 'a.png', positionStart: 1 }),
        bm({ id: 4, fileName: 'a.png', positionStart: 1, userId: 'other' })
      ],
      newUnits: [entry('a.png', 2)]
    });
    const { result } = run(i);
    expect(result.deleted).toBe(1);
    expect(result.deletedItems.map((x) => x.bookmarkId)).toEqual([1]);
    expect(result.carried.sameName).toBe(1);
    expect(result.carriedItems.map((x) => x.bookmarkId)).toEqual([3]);
    expect(result.others).toEqual({ carried: 1, deleted: 1 });
  });

  // 確認モーダルの「残る」と数を合わせる。位置が変わらなかった行も引き継いだ側に数える（書き込みはしない）
  it('位置の変わらない行は書き換えないが、引き継いだ件数と items には入れる', () => {
    const i = input({
      bookmarks: [bm({ id: 1, fileName: 'a.png', positionStart: 1 })],
      newUnits: [entry('a.png', 1)]
    });
    const { updates, result } = run(i);
    expect(updates).toEqual([]);
    expect(result.carried.sameName).toBe(1);
    expect(result.carriedItems.map((x) => x.bookmarkId)).toEqual([1]);
  });

  it('items は上限まで、件数は全数', () => {
    const n = BOOKMARK_CARRY_ITEMS_LIMIT + 5;
    const bookmarks = Array.from({ length: n }, (_, k) => bm({ id: k + 1, fileName: `g${k}.png` }));
    const { result, deletes } = run(input({ bookmarks }));
    expect(deletes).toHaveLength(n);
    expect(result.deleted).toBe(n);
    expect(result.deletedItems).toHaveLength(BOOKMARK_CARRY_ITEMS_LIMIT);
  });
});
