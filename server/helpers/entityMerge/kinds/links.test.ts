// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { planLinkMerge, type MergeLinkRow } from './links';

function link(id: number, url: string, sortOrder: number): MergeLinkRow {
  return { id, url, sortOrder };
}

describe('planLinkMerge', () => {
  it('to に無い URL は to の最後尾へ、from の並び順で付く', () => {
    const to = [link(1, 'https://a.example/', 0)];
    const from = [link(11, 'https://c.example/', 1), link(10, 'https://b.example/', 0)];
    expect(planLinkMerge(to, from)).toEqual([
      { id: 10, sortOrder: 1 },
      { id: 11, sortOrder: 2 }
    ]);
  });

  it('URL が完全一致するものは捨てる', () => {
    const to = [link(1, 'https://a.example/', 0)];
    const from = [link(10, 'https://a.example/', 0), link(11, 'https://b.example/', 1)];
    expect(planLinkMerge(to, from)).toEqual([{ id: 11, sortOrder: 1 }]);
  });

  it('to が空でも from 内の並び順のまま 0 から付く', () => {
    const from = [link(11, 'https://b.example/', 1), link(10, 'https://a.example/', 0)];
    expect(planLinkMerge([], from)).toEqual([
      { id: 10, sortOrder: 0 },
      { id: 11, sortOrder: 1 }
    ]);
  });

  it('from が空なら空配列', () => {
    const to = [link(1, 'https://a.example/', 0)];
    expect(planLinkMerge(to, [])).toEqual([]);
  });

  it('全て重複していれば空配列', () => {
    const to = [link(1, 'https://a.example/', 0), link(2, 'https://b.example/', 1)];
    const from = [link(10, 'https://b.example/', 0), link(11, 'https://a.example/', 1)];
    expect(planLinkMerge(to, from)).toEqual([]);
  });

  it('URL の末尾スラッシュ違いなど再正規化はしない（完全一致のみ捨てる）', () => {
    const to = [link(1, 'https://a.example', 0)];
    const from = [link(10, 'https://a.example/', 0)];
    expect(planLinkMerge(to, from)).toEqual([{ id: 10, sortOrder: 1 }]);
  });
});
