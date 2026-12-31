import { describe, expect, it } from 'vitest';
import { filterTagInbox, neighborOf, tagPlatformOptions } from './tagInboxView';

const item = (name: string, platformIds = [1], hidden = false) => ({
  name,
  collectedCount: 1,
  workCount: 0,
  platformIds,
  hidden
});
const names = (items: { name: string }[]) => items.map((i) => i.name);

describe('filterTagInbox', () => {
  const items = [item('ねこみみ', [1, 2]), item('制服', [2]), item('新着', [1], true)];
  it('未登録と「出さない」を分け、サイトと名前（かなは区別しない）で絞る', () => {
    const all = { hidden: false, platformId: null, bracketOnly: false, q: '' };
    expect(names(filterTagInbox(items, all))).toEqual(['ねこみみ', '制服']);
    expect(names(filterTagInbox(items, { ...all, hidden: true }))).toEqual(['新着']);
    expect(names(filterTagInbox(items, { ...all, platformId: 1 }))).toEqual(['ねこみみ']);
    expect(names(filterTagInbox(items, { ...all, q: ' ネコ ' }))).toEqual(['ねこみみ']);
  });

  it('括弧で分けられる名前だけに絞る（全角の括弧も。作品名だけの括弧は除く）', () => {
    const mixed = [item('A(B)'), item('A（B）'), item('(作品)'), item('制服')];
    const filters = { hidden: false, platformId: null, bracketOnly: true, q: '' };
    expect(names(filterTagInbox(mixed, filters))).toEqual(['A(B)', 'A（B）']);
  });
});

describe('neighborOf', () => {
  const items = [item('a'), item('b'), item('c')];
  it('決めた行の次へ進み、最後の行なら 1 つ前へ戻る', () => {
    expect(neighborOf(items, 'a')?.name).toBe('b');
    expect(neighborOf(items, 'c')?.name).toBe('b');
    expect(neighborOf([item('a')], 'a')).toBeNull();
    expect(neighborOf(items, '無い')).toBeNull();
  });
});

describe('tagPlatformOptions', () => {
  it('一覧に出てくるサイトだけを名前順に出す', () => {
    const platforms = new Map([
      [1, 'サイト B'],
      [2, 'サイト A'],
      [3, 'サイト C']
    ]);
    expect(tagPlatformOptions([item('a', [1]), item('b', [2, 1])], platforms)).toEqual([
      { id: 2, name: 'サイト A' },
      { id: 1, name: 'サイト B' }
    ]);
  });
});
