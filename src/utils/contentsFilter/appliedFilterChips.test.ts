import { describe, expect, it } from 'vitest';
import { defaultFilterState, type FilterState } from '../../types/contentsFilter';
import {
  buildAppliedFilterChips,
  findMissingFilterIds,
  type AppliedFilterChipsInput
} from './appliedFilterChips';

const tags = [
  { id: 1, name: 'キャラA', primaryParentTitle: '作品X' },
  { id: 2, name: '風景' },
  { id: 3, name: '水彩', primaryParentTitle: '画材' },
  { id: 4, name: 'キャラA', primaryParentTitle: '作品Y' }
];
const platforms = [
  { id: '5', name: 'Booth' },
  { id: '6', name: 'Fanbox' }
];
const lists = [
  { id: 10, name: 'お気に入り', isOwner: true, ownerName: 'jin' },
  { id: 11, name: '共有', isOwner: false, ownerName: 'taro' }
];

function input(f: Partial<FilterState>, over: Partial<AppliedFilterChipsInput> = {}) {
  return {
    filterState: { ...defaultFilterState, ...f },
    tags,
    platforms,
    contentTypes: [{ id: 'manga', name: 'マンガ' }],
    maturityRatings: [{ id: 'r18', name: 'R18' }],
    lists,
    listsLoaded: true,
    redirects: { tags: new Map(), platforms: new Map() },
    isAdmin: true,
    ...over
  } satisfies AppliedFilterChipsInput;
}

const build = (f: Partial<FilterState>, over: Partial<AppliedFilterChipsInput> = {}) =>
  buildAppliedFilterChips(input(f, over));

describe('buildAppliedFilterChips', () => {
  it('何も無ければ空（tagMode だけでもチップにしない）', () => {
    expect(build({})).toEqual([]);
    expect(build({ tagMode: 'and' })).toEqual([]);
  });

  it('マイリスト（自分 / 他人）', () => {
    const [own] = build({ list: 10 });
    expect(own).toMatchObject({
      label: 'マイリスト お気に入り',
      tone: 'default',
      patch: { list: null }
    });
    expect(own.removeLabel).toBe('「マイリスト お気に入り」を外す');
    expect(build({ list: 11 })[0].label).toBe('マイリスト 共有（taro）');
  });

  it('種別・プラットフォーム・作品形式・レーティングは prefix の有無どおり', () => {
    const chips = build({
      platformTypes: ['purchase', 'subscription'],
      platformIds: [5],
      contentTypes: ['manga'],
      maturityRatings: ['r18']
    });
    expect(chips.map((c) => c.label)).toEqual([
      '種別 購入',
      '種別 サブスク',
      'Booth',
      'マンガ',
      'R18'
    ]);
    expect(chips[0].patch).toEqual({ platformTypes: ['subscription'] });
    expect(chips[2].patch).toEqual({ platformIds: [] });
    expect(chips[3].patch).toEqual({ contentTypes: [] });
    expect(chips[4].patch).toEqual({ maturityRatings: [] });
  });

  it('タグと除外タグ（1 件だけ抜く）。親の名前は同名のタグがあるものだけ', () => {
    const chips = build({ includeTags: [1, 2], excludeTags: [3] });
    expect(chips.map((c) => [c.label, c.tone])).toEqual([
      ['タグ キャラA (作品X)', 'default'],
      ['タグ 風景', 'default'],
      ['除外 水彩', 'exclude']
    ]);
    expect(chips[0].patch).toEqual({ includeTags: [2] });
    expect(chips[2].patch).toEqual({ excludeTags: [] });
  });

  it('スコア範囲・未設定・消化', () => {
    const chips = build({
      scoreMin: 2,
      scoreMax: 4,
      scoreUnset: true,
      progress: ['none', 'completed']
    });
    expect(chips.map((c) => c.label)).toEqual([
      'スコア 2 〜 4',
      'スコア 未設定',
      '消化 未消化',
      '消化 消化済み'
    ]);
    expect(chips[0].patch).toEqual({ scoreMin: null, scoreMax: null });
    expect(chips[1].patch).toEqual({ scoreUnset: false });
    expect(chips[2].patch).toEqual({ progress: ['completed'] });
  });

  it('日付プリセット中は期間名のチップになり、× で印と from/to を全部消す', () => {
    const chips = build({
      purchaseDatePreset: 'thisMonth',
      purchaseDateFrom: '2026-11-01',
      purchaseDateTo: '2026-11-30',
      releaseDatePreset: 'last30d',
      releaseDateFrom: '2026-10-26',
      releaseDateTo: '2026-11-24'
    });
    expect(chips.map((c) => c.label)).toEqual(['リリース日 直近 30 日', '購入日 今月']);
    expect(chips[0].patch).toEqual({
      releaseDatePreset: null,
      releaseDateFrom: null,
      releaseDateTo: null
    });
    expect(chips[1].patch).toEqual({
      purchaseDatePreset: null,
      purchaseDateFrom: null,
      purchaseDateTo: null
    });
  });

  it('日付と価格', () => {
    const chips = build({
      releaseDateFrom: '2025-01-01',
      purchaseDateTo: '2025-12-31',
      priceMin: 1000,
      priceMax: 3000
    });
    expect(chips.map((c) => c.label)).toEqual([
      'リリース日 2025-01-01〜',
      '購入日 〜2025-12-31',
      '価格 ¥1,000〜¥3,000'
    ]);
    expect(chips[0].patch).toEqual({ releaseDateFrom: null, releaseDateTo: null });
    expect(chips[1].patch).toEqual({ purchaseDateFrom: null, purchaseDateTo: null });
    expect(chips[2].patch).toEqual({ priceMin: null, priceMax: null });
    expect(build({ releaseDateFrom: 'a', releaseDateTo: 'b' })[0].label).toBe('リリース日 a〜b');
    expect(build({ purchaseDateFrom: 'a', purchaseDateTo: 'b' })[0].label).toBe('購入日 a〜b');
  });

  it('価格は非 admin では出さない', () => {
    expect(build({ priceMin: 1000 }, { isAdmin: false })).toEqual([]);
    expect(build({ priceMax: 500 })[0].label).toBe('価格 〜¥500');
  });

  it('順序: リスト → 種別 → PF → 形式 → レーティング → タグ → 除外 → スコア → 消化 → 日付 → 価格', () => {
    const chips = build({
      priceMin: 1,
      releaseDateFrom: 'a',
      purchaseDateFrom: 'b',
      progress: ['partial'],
      scoreUnset: true,
      scoreMin: 1,
      excludeTags: [3],
      includeTags: [2],
      maturityRatings: ['r18'],
      contentTypes: ['manga'],
      platformIds: [5],
      platformTypes: ['purchase'],
      list: 10
    });
    expect(chips.map((c) => c.key.split('-')[0])).toEqual([
      'list',
      'ptype',
      'pid',
      'ct',
      'mr',
      'tag',
      'xtag',
      'score',
      'score',
      'progress',
      'release',
      'purchase',
      'price'
    ]);
    expect(new Set(chips.map((c) => c.key)).size).toBe(chips.length);
  });

  describe('欠番', () => {
    it('タグ: 削除済み / 統合済みの文言と aria-label', () => {
      const redirects = {
        tags: new Map([[91, { from: '旧', to: '新' }]]),
        platforms: new Map()
      };
      const chips = build({ includeTags: [90, 91, 1], excludeTags: [92] }, { redirects });
      expect(chips[0]).toMatchObject({
        label: '削除済み(#90)',
        tone: 'missing',
        removeLabel: '削除済みのタグ #90 を外す',
        patch: { includeTags: [91, 1] }
      });
      expect(chips[1]).toMatchObject({
        label: '統合済み: 旧 → 新',
        tone: 'missing',
        removeLabel: '統合済みのタグ「旧」を外す'
      });
      expect(chips[3]).toMatchObject({
        label: '削除済み(#92)',
        removeLabel: '削除済みの除外タグ #92 を外す',
        patch: { excludeTags: [] }
      });
    });

    it('プラットフォームとリスト', () => {
      const redirects = {
        tags: new Map(),
        platforms: new Map([[77, { from: 'A', to: 'B・C' }]])
      };
      const chips = build({ platformIds: [77, 78], list: 99 }, { redirects });
      expect(chips.map((c) => c.removeLabel)).toEqual([
        '削除済みのリスト #99 を外す',
        '統合済みのプラットフォーム「A」を外す',
        '削除済みのプラットフォーム #78 を外す'
      ]);
      expect(chips[0].patch).toEqual({ list: null });
      expect(chips[2].patch).toEqual({ platformIds: [77] });
      expect(chips.every((c) => c.tone === 'missing')).toBe(true);
    });

    it('マスタ未取得の種類は欠番扱いしない', () => {
      const chips = build(
        { includeTags: [90], platformIds: [78], list: 99 },
        { tags: [], platforms: [], listsLoaded: false, lists: [] }
      );
      expect(chips).toEqual([]);
    });
  });
});

describe('findMissingFilterIds', () => {
  it('取得済みなら含まれない ID だけ返す', () => {
    const r = findMissingFilterIds({
      filterState: { includeTags: [1, 9], excludeTags: [8], platformIds: [5, 7], list: 12 },
      tags,
      platforms,
      lists,
      listsLoaded: true
    });
    expect(r).toEqual({ includeTags: [9], excludeTags: [8], platforms: [7], list: 12 });
  });
  it('リストが見つかれば null', () => {
    const r = findMissingFilterIds({
      filterState: { includeTags: [], excludeTags: [], platformIds: [], list: 10 },
      tags,
      platforms,
      lists,
      listsLoaded: true
    });
    expect(r.list).toBeNull();
  });
});
