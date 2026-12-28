import { describe, it, expect } from 'vitest';
import {
  withPlaylistUpserted,
  withPlaylistRemoved,
  withPlaylistOrder,
  withItemMoved,
  withItemRemoved,
  withItemCount
} from './playlistsState';
import type { PlaylistDto, PlaylistItemDto } from '../types/playlist';

function pl(id: number, over: Partial<PlaylistDto> = {}): PlaylistDto {
  return {
    id,
    name: `リスト${id}`,
    icon: 'headphones',
    isShared: false,
    sortOrder: id,
    isOwner: true,
    ownerName: 'me',
    itemCount: 0,
    createdAt: `2026-08-${String(id).padStart(2, '0')}T00:00:00.000Z`,
    updatedAt: '2026-08-30T00:00:00.000Z',
    ...over
  };
}

function item(id: number, position: number): PlaylistItemDto {
  return { id, contentId: 1, fileIndex: position, fileName: `${position}.mp3`, position };
}

describe('withPlaylistUpserted', () => {
  it('新規は足して sortOrder 順に並べる', () => {
    const next = withPlaylistUpserted([pl(1), pl(3)], pl(2));
    expect(next.map((p) => p.id)).toEqual([1, 2, 3]);
  });

  it('既存は差し替える（重複させない）', () => {
    const next = withPlaylistUpserted([pl(1), pl(2)], pl(2, { name: '改名' }));
    expect(next).toHaveLength(2);
    expect(next.find((p) => p.id === 2)!.name).toBe('改名');
  });

  it('sortOrder が同値なら作成順で並ぶ', () => {
    const a = pl(5, { sortOrder: 0, createdAt: '2026-08-01T00:00:00.000Z' });
    const b = pl(6, { sortOrder: 0, createdAt: '2026-08-02T00:00:00.000Z' });
    expect(withPlaylistUpserted([b], a).map((p) => p.id)).toEqual([5, 6]);
  });

  // 元の配列を破壊しない（in-place だと useSyncExternalStore が再レンダーしない）
  it('入力配列を書き換えない', () => {
    const list = [pl(1)];
    withPlaylistUpserted(list, pl(2));
    expect(list).toHaveLength(1);
  });
});

describe('withPlaylistRemoved', () => {
  it('該当を除く', () => {
    expect(withPlaylistRemoved([pl(1), pl(2)], 1).map((p) => p.id)).toEqual([2]);
  });

  // 変化が無ければ同一参照（呼び出し側が無駄な通知を握り潰せる）
  it('該当が無ければ同一配列を返す', () => {
    const list = [pl(1)];
    expect(withPlaylistRemoved(list, 99)).toBe(list);
  });
});

describe('withPlaylistOrder', () => {
  it('ids の順に sortOrder を 0 から振り直す', () => {
    const next = withPlaylistOrder([pl(1), pl(2), pl(3)], [3, 1, 2]);
    expect(next.map((p) => p.id)).toEqual([3, 1, 2]);
    expect(next.map((p) => p.sortOrder)).toEqual([0, 1, 2]);
  });

  // 他人の共有分はドラッグ対象にしないので ids に入らない。触らず末尾へ残す
  it('ids に無いものは sortOrder を変えない', () => {
    const others = pl(9, { sortOrder: 99, isOwner: false });
    const next = withPlaylistOrder([pl(1), pl(2), others], [2, 1]);
    expect(next.map((p) => p.id)).toEqual([2, 1, 9]);
    expect(next.find((p) => p.id === 9)!.sortOrder).toBe(99);
  });

  it('対象が1つも無ければ同一配列を返す', () => {
    const list = [pl(1)];
    expect(withPlaylistOrder(list, [98, 99])).toBe(list);
  });
});

describe('withItemMoved', () => {
  it('位置を移して position を 0 から振り直す', () => {
    const next = withItemMoved([item(10, 0), item(11, 1), item(12, 2)], 2, 0);
    expect(next.map((i) => i.id)).toEqual([12, 10, 11]);
    expect(next.map((i) => i.position)).toEqual([0, 1, 2]);
  });

  it('同じ位置への移動は同一配列を返す', () => {
    const items = [item(10, 0), item(11, 1)];
    expect(withItemMoved(items, 1, 1)).toBe(items);
  });

  it.each([
    ['from が範囲外', -1, 0],
    ['to が範囲外', 0, 5]
  ])('%s なら同一配列を返す', (_label, from, to) => {
    const items = [item(10, 0), item(11, 1)];
    expect(withItemMoved(items, from, to)).toBe(items);
  });
});

describe('withItemRemoved', () => {
  /**
   * position は詰め直さない。サーバも詰めておらず、取得は
   * orderBy: [{position:'asc'},{id:'asc'}] のタイブレークで穴を吸収する。
   * ここで詰めると次の並べ替えでサーバと食い違う。
   */
  it('該当を除き position は詰め直さない', () => {
    const next = withItemRemoved([item(10, 0), item(11, 1), item(12, 2)], 11);
    expect(next.map((i) => i.id)).toEqual([10, 12]);
    expect(next.map((i) => i.position)).toEqual([0, 2]);
  });

  it('該当が無ければ同一配列を返す', () => {
    const items = [item(10, 0)];
    expect(withItemRemoved(items, 99)).toBe(items);
  });
});

describe('withItemCount', () => {
  it('件数を差し替える', () => {
    expect(withItemCount([pl(1)], 1, 5).find((p) => p.id === 1)!.itemCount).toBe(5);
  });

  it('同じ件数なら同一配列を返す', () => {
    const list = [pl(1, { itemCount: 3 })];
    expect(withItemCount(list, 1, 3)).toBe(list);
  });

  it('該当が無ければ同一配列を返す', () => {
    const list = [pl(1)];
    expect(withItemCount(list, 99, 5)).toBe(list);
  });
});

// ブックマークリストなど別の行型からも同じ関数を使う（総称の制約は id / sortOrder / createdAt / itemCount だけ）
describe('総称（別の行型）', () => {
  interface Row {
    id: number;
    sortOrder: number;
    createdAt: string;
    itemCount: number;
    label: string;
  }
  const row = (id: number): Row => ({
    id,
    sortOrder: id,
    createdAt: `2026-08-${String(id).padStart(2, '0')}T00:00:00.000Z`,
    itemCount: 0,
    label: `行${id}`
  });

  it('upsert / order / count / remove が行の型を保ったまま動く', () => {
    let list: Row[] = [row(1), row(2)];
    list = withPlaylistUpserted(list, { ...row(3), label: '新' });
    expect(list.map((r) => r.label)).toEqual(['行1', '行2', '新']);
    list = withPlaylistOrder(list, [3, 1, 2]);
    expect(list.map((r) => r.id)).toEqual([3, 1, 2]);
    list = withItemCount(list, 1, 4);
    expect(list.find((r) => r.id === 1)?.itemCount).toBe(4);
    expect(withPlaylistRemoved(list, 2).map((r) => r.id)).toEqual([3, 1]);
  });
});
