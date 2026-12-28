import { describe, expect, it } from 'vitest';
import { classifyPreview } from './classifyPreview';
import type { CarryBookmark, CarryInput, CarryUnit } from './planBookmarkCarry';

const ME = 'me';
const bm = (id: number, over: Partial<CarryBookmark> = {}): CarryBookmark => ({
  id,
  userId: ME,
  kind: 'page',
  fileIndex: 0,
  positionStart: id,
  positionEnd: null,
  filePath: 'content.cbz',
  fileName: `p${id}.png`,
  comment: null,
  ...over
});
const page = (name: string, hash = true): CarryUnit => ({
  filePath: 'content.cbz',
  fileName: name,
  fileIndex: 0,
  page: 1,
  hash64: hash ? '00ff00ff00ff00ff' : null,
  hash256: hash ? 'ab'.repeat(32) : null
});
const input = (over: Partial<CarryInput>): CarryInput => ({
  mode: 'page',
  contentId: 1,
  bookmarks: [],
  oldUnits: [],
  newUnits: [],
  oldFileCount: 1,
  newFileCount: 1,
  ...over
});
const run = (i: CarryInput, canMatchByHash = true) =>
  classifyPreview({ input: i, selfUserId: ME, canMatchByHash });

describe('classifyPreview', () => {
  it('名前で当たるものは keep（items に入れず counts.keep）', () => {
    const r = run(
      input({ bookmarks: [bm(1)], oldUnits: [page('p1.png')], newUnits: [page('p1.png')] })
    );
    expect(r.items).toEqual([]);
    expect(r.counts).toEqual({ keep: 1, match: 0, delete: 0 });
  });

  it('keptMap で当たるものも keep', () => {
    const r = run(
      input({
        bookmarks: [bm(1)],
        oldUnits: [page('p1.png')],
        newUnits: [page('q.png')],
        keptMap: new Map([['e:p1.png', 'e:q.png']])
      })
    );
    expect(r.counts.keep).toBe(1);
  });

  it('名前で当たらず、旧にハッシュがあり、取られていない新しい単位があれば絵で照合（hash_candidate）', () => {
    const r = run(
      input({ bookmarks: [bm(1)], oldUnits: [page('p1.png')], newUnits: [page('x.png')] })
    );
    expect(r.items).toHaveLength(1);
    expect(r.items[0]).toMatchObject({ outcome: 'match', reason: 'hash_candidate', bookmarkId: 1 });
    expect(r.counts).toEqual({ keep: 0, match: 1, delete: 0 });
  });

  it('旧にハッシュが無ければ消える（no_hash）', () => {
    const r = run(
      input({ bookmarks: [bm(1)], oldUnits: [page('p1.png', false)], newUnits: [page('x.png')] })
    );
    expect(r.items[0]).toMatchObject({ outcome: 'delete', reason: 'no_hash' });
  });

  it('相手になれる新しい単位が無ければ消える（no_counterpart）', () => {
    const r = run(input({ bookmarks: [bm(1)], oldUnits: [page('p1.png')], newUnits: [] }));
    expect(r.items[0]).toMatchObject({ outcome: 'delete', reason: 'no_counterpart' });
  });

  it('名前で取られた新しい単位は相手にならない', () => {
    const r = run(
      input({
        bookmarks: [bm(1), bm(2)],
        oldUnits: [page('p1.png'), page('p2.png')],
        newUnits: [page('p1.png')]
      })
    );
    expect(r.counts).toEqual({ keep: 1, match: 0, delete: 1 });
    expect(r.items[0]).toMatchObject({ bookmarkId: 2, reason: 'no_counterpart' });
  });

  it('アンカーが無いブックマークは消える（no_anchor）', () => {
    const r = run(
      input({
        bookmarks: [bm(1, { filePath: null, fileName: null })],
        oldUnits: [page('p1.png')],
        newUnits: [page('x.png')]
      })
    );
    expect(r.items[0]).toMatchObject({ outcome: 'delete', reason: 'no_anchor' });
  });

  it('絵で照合できない種類（動画以外のファイル）は消える', () => {
    const r = run(
      input({
        mode: 'file',
        bookmarks: [bm(1, { filePath: 'a.txt', fileName: null })],
        oldUnits: [{ filePath: 'a.txt', fileName: null, fileIndex: 0, page: null }],
        newUnits: [{ filePath: 'b.txt', fileName: null, fileIndex: 0, page: null }],
        oldFileCount: 2,
        newFileCount: 2
      }),
      false
    );
    expect(r.items[0]).toMatchObject({ outcome: 'delete', reason: 'no_counterpart' });
  });

  it('1 ファイル同士は keep', () => {
    const r = run(
      input({
        mode: 'file',
        bookmarks: [bm(1, { filePath: 'a.txt', fileName: null })],
        oldUnits: [{ filePath: 'a.txt', fileName: null, fileIndex: 0, page: null }],
        newUnits: [{ filePath: 'b.txt', fileName: null, fileIndex: 0, page: null }]
      }),
      false
    );
    expect(r.counts.keep).toBe(1);
  });

  it('items は自分の分だけで 消える → 絵で照合 の順。他のユーザーは others に数える', () => {
    const r = run(
      input({
        bookmarks: [bm(1), bm(2, { fileName: 'gone.png' }), bm(3, { userId: 'other' })],
        oldUnits: [page('p1.png'), page('gone.png', false), page('p3.png')],
        newUnits: [page('x.png')]
      })
    );
    expect(r.items.map((i) => [i.bookmarkId, i.outcome])).toEqual([
      [2, 'delete'],
      [1, 'match']
    ]);
    expect(r.counts).toEqual({ keep: 0, match: 1, delete: 1 });
    expect(r.others).toEqual({ keep: 0, match: 1, delete: 0 });
  });
});
