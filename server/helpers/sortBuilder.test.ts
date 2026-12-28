// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { buildOrderByItem, parseSortParam, isListOrderSort } from './sortBuilder';

describe('buildOrderByItem', () => {
  it('date → createdAt（PriceRecord 移行後の代替）', () => {
    expect(buildOrderByItem('date', 'desc')).toEqual({ createdAt: 'desc' });
  });

  // 同じ日の中は時刻で並べる。時刻の無い作品は「その日の始まり」扱い（古い順で先頭・新しい順で末尾）
  it('releaseDate → 日付、同じ日の中は時刻（時刻なしはその日の始まり）', () => {
    expect(buildOrderByItem('releaseDate', 'asc')).toEqual([
      { releaseDate: 'asc' },
      { releasedAt: { sort: 'asc', nulls: 'first' } }
    ]);
    expect(buildOrderByItem('releaseDate', 'desc')).toEqual([
      { releaseDate: 'desc' },
      { releasedAt: { sort: 'desc', nulls: 'last' } }
    ]);
  });

  it('price → null（PriceRecord 集計ソートは未実装）', () => {
    expect(buildOrderByItem('price', 'asc')).toBeNull();
  });

  it('rating → score', () => {
    expect(buildOrderByItem('rating', 'desc')).toEqual({ score: 'desc' });
  });

  it('accessedAt → accessedAt', () => {
    expect(buildOrderByItem('accessedAt', 'asc')).toEqual({ accessedAt: 'asc' });
  });

  it('title → title', () => {
    expect(buildOrderByItem('title', 'asc')).toEqual({ title: 'asc' });
  });

  it('createdAt → createdAt', () => {
    expect(buildOrderByItem('createdAt', 'desc')).toEqual({ createdAt: 'desc' });
  });

  it('updatedAt → updatedAt', () => {
    expect(buildOrderByItem('updatedAt', 'asc')).toEqual({ updatedAt: 'asc' });
  });

  it('volNumber → 巻数未設定（null）を末尾に回す', () => {
    // シリーズ個別ページの既定ソート。null 先頭だと巻数不明の作品が1巻より前に出てしまう
    expect(buildOrderByItem('volNumber', 'asc')).toEqual({
      volNumber: { sort: 'asc', nulls: 'last' }
    });
  });

  // ゴミ箱一覧の既定ソート軸。通常一覧では deletedAt が全件 null なので実質意味を持たない
  it('deletedAt → deletedAt', () => {
    expect(buildOrderByItem('deletedAt', 'desc')).toEqual({ deletedAt: 'desc' });
  });

  it('不明なフィールドは null を返す', () => {
    expect(buildOrderByItem('unknown', 'asc')).toBeNull();
  });

  it('order が asc 以外は desc になる', () => {
    expect(buildOrderByItem('title', 'invalid')).toEqual({ title: 'desc' });
  });
});

describe('parseSortParam', () => {
  it('空文字はデフォルト { id: desc } を返す', () => {
    expect(parseSortParam('')).toEqual({ id: 'desc' });
  });

  it('複数の列に開くソート（releaseDate）は平らに並べる', () => {
    expect(parseSortParam('releaseDate:desc,title:asc')).toEqual([
      { releaseDate: 'desc' },
      { releasedAt: { sort: 'desc', nulls: 'last' } },
      { title: 'asc' }
    ]);
  });

  it('単一ソートを解析する', () => {
    expect(parseSortParam('title:asc')).toEqual([{ title: 'asc' }]);
  });

  it('複数ソートをカンマ区切りで解析する', () => {
    expect(parseSortParam('date:desc,title:asc')).toEqual([
      { createdAt: 'desc' },
      { title: 'asc' }
    ]);
  });

  it('不明なフィールドを含む場合は除外する', () => {
    expect(parseSortParam('unknown:asc,title:desc')).toEqual([{ title: 'desc' }]);
  });

  // listOrder は Content.orderBy で表現できず、専用の逆向きクエリが担当する。
  // list 未指定のまま listOrder が来ても既定へ落ちて壊れないことを固定する
  it('listOrder のみなら既定 { id: desc } に落ちる', () => {
    expect(parseSortParam('listOrder:desc')).toEqual({ id: 'desc' });
  });
});

describe('isListOrderSort', () => {
  it('先頭が listOrder なら order を返す', () => {
    expect(isListOrderSort('listOrder:asc')).toEqual({ order: 'asc' });
    expect(isListOrderSort('listOrder:desc')).toEqual({ order: 'desc' });
  });

  it('第2キー以降の listOrder は無視する（逆向きクエリでは合成できないため）', () => {
    expect(isListOrderSort('title:asc,listOrder:desc')).toBeNull();
  });

  it('listOrder を含まなければ null', () => {
    expect(isListOrderSort('title:asc')).toBeNull();
    expect(isListOrderSort('')).toBeNull();
  });

  it('order 省略・不正値は desc に倒す', () => {
    expect(isListOrderSort('listOrder:')).toEqual({ order: 'desc' });
    expect(isListOrderSort('listOrder:xxx')).toEqual({ order: 'desc' });
  });
});
