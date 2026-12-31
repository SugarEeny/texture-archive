import { describe, it, expect } from 'vitest';
import type { TagCategoryWithCount, TagDetail } from '@/services/api';
import type { TagOrder } from '@/types/tagOrder';
import { applyMasterFilters } from '../applyMasterFilters';
import { buildFilterChips } from '../masterFilterLabels';
import type { MasterFilterValues } from '../types';
import { buildTagFilterDefs } from './tagFilters';

const categories: TagCategoryWithCount[] = [
  { id: 2, name: 'ジャンル', autoSplit: false, tagCount: 0 },
  { id: 1, name: 'キャラクター', autoSplit: false, tagCount: 0 }
];

function tag(id: number, name: string, overrides: Partial<TagDetail> = {}): TagDetail {
  return {
    id,
    name,
    categoryId: null,
    adult: false,
    primaryParentId: null,
    primaryParentTitle: null,
    parentIds: [],
    usageCount: 0,
    aliases: [],
    ...overrides
  };
}

const tags: TagDetail[] = [
  tag(1, '衣装', { categoryId: 2 }),
  tag(2, '学校', { categoryId: 2 }),
  tag(3, '制服', { parentIds: [1, 2], primaryParentId: 1, primaryParentTitle: '衣装' }),
  // 主たる親だけが入っていて、親の一覧に無い行も実在する
  tag(4, '水着', { primaryParentId: 1, primaryParentTitle: '衣装', adult: true }),
  tag(5, '水着', { primaryParentId: 2, primaryParentTitle: '学校', categoryId: 1 }),
  tag(6, '競泳水着', { parentIds: [4], primaryParentId: 4, primaryParentTitle: '水着' })
];

const defs = buildTagFilterDefs(tags, categories, true, 'name');
const idsFor = (values: MasterFilterValues) =>
  applyMasterFilters(tags, defs, values).map((t) => t.id);

function optionsOf(key: string) {
  const def = defs.find((d) => d.key === key);
  if (def?.kind !== 'multi') throw new Error(`${key} の def が見つからない`);
  return def.options;
}

describe('buildTagFilterDefs', () => {
  it('親タグの候補は、誰かの親になっているタグだけ。同名のタグがあれば親の名前を添える', () => {
    expect(optionsOf('parents')).toEqual([
      { id: '1', label: '衣装', groupId: '2' },
      { id: '2', label: '学校', groupId: '2' },
      { id: '4', label: '水着 (衣装)', groupId: 'none' }
    ]);
  });

  it('親タグのタブは、候補のあるカテゴリーだけ', () => {
    const [parents] = defs;
    expect(parents?.kind === 'multi' && parents.groups).toEqual([
      { id: 'none', label: '未分類' },
      { id: '2', label: 'ジャンル' }
    ]);
  });

  it('親タグの候補は設定の並び順に従う。使用件数の代わりに、直接の子の数の多い順で並べる', () => {
    const labels = (order: TagOrder) => {
      const [parents] = buildTagFilterDefs(
        [...tags, tag(7, '春服', { parentIds: [2] })],
        categories,
        true,
        order
      );
      return parents?.kind === 'multi' ? parents.options.map((o) => o.label) : [];
    };
    // 子の数: 学校 3・衣装 2・水着 (衣装) 1
    expect(labels('usage')).toEqual(['学校', '衣装', '水着 (衣装)']);
    expect(labels('name')).toEqual(['衣装', '学校', '水着 (衣装)']);
    expect(labels('newest')).toEqual(['水着 (衣装)', '学校', '衣装']);
  });

  it('見えない親（一覧に無い ID）は候補に出さない', () => {
    const [parents] = buildTagFilterDefs(
      [tag(3, '制服', { parentIds: [99] })],
      categories,
      true,
      'name'
    );
    expect(parents?.kind === 'multi' && parents.options).toEqual([]);
  });

  it('親タグ: 直接の子だけが当たる。主たる親だけの行も当たり、複数選ぶとどれかで当たる', () => {
    expect(idsFor({ parents: { kind: 'multi', ids: ['1'] } })).toEqual([3, 4]);
    expect(idsFor({ parents: { kind: 'multi', ids: ['2', '4'] } })).toEqual([3, 5, 6]);
  });

  it('親タグ: 除外は親の無いタグを残す。AND は両方の子だけ', () => {
    expect(idsFor({ parents: { kind: 'multi', ids: [], excludeIds: ['1'] } })).toEqual([
      1, 2, 5, 6
    ]);
    expect(idsFor({ parents: { kind: 'multi', ids: ['1', '2'], match: 'and' } })).toEqual([3]);
  });

  it('OR / AND を選べるのは、1 件が複数の値を持つ親タグだけ', () => {
    const selectable = defs.filter((d) => d.kind === 'multi' && d.allowMatchAll).map((d) => d.key);
    expect(selectable).toEqual(['parents']);
  });

  it('親タグの有無で絞れる', () => {
    expect(idsFor({ hasParent: { kind: 'choice', value: 'yes' } })).toEqual([3, 4, 5, 6]);
    expect(idsFor({ hasParent: { kind: 'choice', value: 'no' } })).toEqual([1, 2]);
  });

  it('カテゴリーは未分類を先頭に名前順で並び、未分類でも絞れる', () => {
    expect(optionsOf('categories').map((o) => o.label)).toEqual([
      '未分類',
      'キャラクター',
      'ジャンル'
    ]);
    expect(idsFor({ categories: { kind: 'multi', ids: ['none', '1'] } })).toEqual([3, 4, 5, 6]);
    expect(idsFor({ categories: { kind: 'multi', ids: ['2'] } })).toEqual([1, 2]);
  });

  it('成人向けで絞れて、別の条件とは AND になる', () => {
    expect(idsFor({ adult: { kind: 'choice', value: 'yes' } })).toEqual([4]);
    expect(
      idsFor({
        parents: { kind: 'multi', ids: ['1'] },
        adult: { kind: 'choice', value: 'no' }
      })
    ).toEqual([3]);
  });

  it('適用中の条件の文言', () => {
    const chips = buildFilterChips(defs, {
      parents: { kind: 'multi', ids: ['4'] },
      hasParent: { kind: 'choice', value: 'yes' },
      categories: { kind: 'multi', ids: ['none'] },
      adult: { kind: 'choice', value: 'no' }
    });
    expect(chips.map((c) => c.label)).toEqual([
      '親タグ: 水着 (衣装)',
      '親タグの有無: あり',
      'カテゴリー: 未分類',
      '成人向け: なし'
    ]);
  });
});
