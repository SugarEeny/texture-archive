import { describe, it, expect } from 'vitest';
import { buildPlanFilterDefs } from './planFilters';
import { applyMasterFilters, setMasterFilterValue } from '../applyMasterFilters';
import type { MasterData, PlatformWithUsage, SubscriptionPlanWithUsage } from '@/services/api';

const creators: MasterData['creatorsWithId'] = [
  { id: 1, name: '佐藤', distinguishingText: null },
  // 同名別人。区別用テキストを添えないと見分けられない
  { id: 2, name: '山田太郎', distinguishingText: 'イラストレーター' },
  { id: 3, name: '山田太郎', distinguishingText: '声優' }
];

const platforms: PlatformWithUsage[] = [
  {
    id: 10,
    name: 'DLsite',
    type: 'subscription',
    iconPath: null,
    domains: [],
    aliases: [],
    billingPeriod: 'rolling',
    provisional: false,
    sourceName: null,
    usageCount: 0
  },
  {
    id: 20,
    name: 'Fantia',
    type: 'subscription',
    iconPath: null,
    domains: [],
    aliases: [],
    billingPeriod: 'rolling',
    provisional: false,
    sourceName: null,
    usageCount: 0
  }
];

function plan(overrides: Partial<SubscriptionPlanWithUsage> = {}): SubscriptionPlanWithUsage {
  return {
    id: 1,
    name: 'テストプラン',
    tier: 1,
    authorId: 1,
    archivedAt: null,
    usageCount: 1,
    platformIds: [],
    bannerPath: null,
    description: null,
    ...overrides
  };
}

const readyLabels = { author: true, platform: true };

describe('buildPlanFilterDefs', () => {
  it('作者: options は plans に現れる authorId の重複除去・ラベル順', () => {
    const plans = [
      plan({ id: 1, authorId: 3 }),
      plan({ id: 2, authorId: 1 }),
      plan({ id: 3, authorId: 3 }) // authorId=3 が重複
    ];
    const defs = buildPlanFilterDefs(plans, creators, platforms, readyLabels);
    const authorDef = defs.find((d) => d.key === 'author');
    if (authorDef?.kind !== 'multi') throw new Error('author def が見つからない');
    expect(authorDef.options).toEqual([
      { id: '1', label: '佐藤' },
      { id: '3', label: '山田太郎（声優）' }
    ]);
  });

  it('作者: resolveLabel は creators から引き、区別用テキスト付きで返す。引けなければ null', () => {
    const plans = [plan({ authorId: 2 })];
    const defs = buildPlanFilterDefs(plans, creators, platforms, readyLabels);
    const authorDef = defs.find((d) => d.key === 'author');
    if (authorDef?.kind !== 'multi') throw new Error('author def が見つからない');
    expect(authorDef.resolveLabel('2')).toBe('山田太郎（イラストレーター）');
    expect(authorDef.resolveLabel('999')).toBeNull();
  });

  it('作者: labelsReady をそのまま渡す', () => {
    const defs = buildPlanFilterDefs([plan()], creators, platforms, {
      author: false,
      platform: true
    });
    const authorDef = defs.find((d) => d.key === 'author');
    if (authorDef?.kind !== 'multi') throw new Error('author def が見つからない');
    expect(authorDef.labelsReady).toBe(false);
  });

  it('作者: applyMasterFilters と組み合わせて authorId で絞れる', () => {
    const plans = [plan({ id: 1, authorId: 1 }), plan({ id: 2, authorId: 2 })];
    const defs = buildPlanFilterDefs(plans, creators, platforms, readyLabels);
    const values = setMasterFilterValue({}, 'author', { kind: 'multi', ids: ['1'] });
    expect(applyMasterFilters(plans, defs, values).map((p) => p.id)).toEqual([1]);
  });

  it('状態: archivedAt が無ければ active、あれば archived と判定する', () => {
    const plans = [
      plan({ id: 1, archivedAt: null }),
      plan({ id: 2, archivedAt: '2024-01-01T00:00:00Z' })
    ];
    const defs = buildPlanFilterDefs(plans, creators, platforms, readyLabels);
    const values = setMasterFilterValue({}, 'status', { kind: 'choice', value: 'archived' });
    expect(applyMasterFilters(plans, defs, values).map((p) => p.id)).toEqual([2]);
  });

  it('作品のプラットフォーム: options は plans の platformIds の和集合（platforms の順）', () => {
    const plans = [
      plan({ id: 1, platformIds: [20] }),
      plan({ id: 2, platformIds: [10, 20] }),
      plan({ id: 3, platformIds: [] })
    ];
    const defs = buildPlanFilterDefs(plans, creators, platforms, readyLabels);
    const platformDef = defs.find((d) => d.key === 'platform');
    if (platformDef?.kind !== 'multi') throw new Error('platform def が見つからない');
    expect(platformDef.options).toEqual([
      { id: '10', label: 'DLsite' },
      { id: '20', label: 'Fantia' }
    ]);
  });

  it('作品のプラットフォーム: resolveLabel は platforms から引く。引けなければ null', () => {
    const defs = buildPlanFilterDefs([plan()], creators, platforms, readyLabels);
    const platformDef = defs.find((d) => d.key === 'platform');
    if (platformDef?.kind !== 'multi') throw new Error('platform def が見つからない');
    expect(platformDef.resolveLabel('10')).toBe('DLsite');
    expect(platformDef.resolveLabel('999')).toBeNull();
  });

  it('作品のプラットフォーム: labelsReady をそのまま渡す', () => {
    const defs = buildPlanFilterDefs([plan()], creators, platforms, {
      author: true,
      platform: false
    });
    const platformDef = defs.find((d) => d.key === 'platform');
    if (platformDef?.kind !== 'multi') throw new Error('platform def が見つからない');
    expect(platformDef.labelsReady).toBe(false);
  });

  it('作品のプラットフォーム: applyMasterFilters と組み合わせて platformIds で絞れる（OR）', () => {
    const plans = [
      plan({ id: 1, platformIds: [10] }),
      plan({ id: 2, platformIds: [20] }),
      plan({ id: 3, platformIds: [] })
    ];
    const defs = buildPlanFilterDefs(plans, creators, platforms, readyLabels);
    const values = setMasterFilterValue({}, 'platform', { kind: 'multi', ids: ['10'] });
    expect(applyMasterFilters(plans, defs, values).map((p) => p.id)).toEqual([1]);
  });

  it('未使用のみ: usageCount === 0 の行だけ残す', () => {
    const plans = [plan({ id: 1, usageCount: 0 }), plan({ id: 2, usageCount: 3 })];
    const defs = buildPlanFilterDefs(plans, creators, platforms, readyLabels);
    const values = { unused: { kind: 'only' as const } };
    expect(applyMasterFilters(plans, defs, values).map((p) => p.id)).toEqual([1]);
  });
});
