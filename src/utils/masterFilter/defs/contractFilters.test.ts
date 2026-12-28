import { describe, it, expect } from 'vitest';
import { buildContractFilterDefs } from './contractFilters';
import { applyMasterFilters, setMasterFilterValue } from '../applyMasterFilters';
import { buildFilterChips } from '../masterFilterLabels';
import type { MasterFilterValues } from '../types';
import type {
  PlatformWithUsage,
  SubscriptionContract,
  SubscriptionPlanWithUsage
} from '@/services/api';

function contract(overrides: Partial<SubscriptionContract> = {}): SubscriptionContract {
  return {
    id: 1,
    targetKind: 'platform',
    targetId: 10,
    targetName: 'Ci-en - 雪見だいふく',
    planId: null,
    platformId: 10,
    planArchived: false,
    amount: 500,
    currency: 'JPY',
    baseAmount: 500,
    baseCurrency: 'JPY',
    cycle: 'monthly',
    startedAt: '2026-01-01',
    endedAt: null,
    note: null,
    source: 'manual',
    externalRef: null,
    paymentCount: 0,
    ...overrides
  };
}

function plan(overrides: Partial<SubscriptionPlanWithUsage> = {}): SubscriptionPlanWithUsage {
  return {
    id: 1,
    name: 'プレミアム',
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

function platform(overrides: Partial<PlatformWithUsage> = {}): PlatformWithUsage {
  return {
    id: 1,
    name: 'テストストア',
    type: 'purchase',
    iconPath: null,
    domains: [],
    aliases: [],
    billingPeriod: 'rolling',
    provisional: false,
    sourceName: null,
    usageCount: 1,
    ...overrides
  };
}

describe('buildContractFilterDefs > platform', () => {
  it('プラットフォーム定額の契約は自身の platformId で当たる', () => {
    const c = contract({ id: 1, targetKind: 'platform', platformId: 10, planId: null });
    const platforms = [platform({ id: 10, name: 'Ci-en' })];
    const defs = buildContractFilterDefs([c], [], platforms, true);
    const values = setMasterFilterValue({}, 'platform', { kind: 'multi', ids: ['10'] });
    expect(applyMasterFilters([c], defs, values).map((x) => x.id)).toEqual([1]);
  });

  it('プラン契約はそのプランの platformIds で当たる（find でなく Map で解決）', () => {
    const planA = plan({ id: 5, platformIds: [20, 21] });
    const planB = plan({ id: 6, platformIds: [22] });
    const contractA = contract({ id: 1, targetKind: 'plan', planId: 5, platformId: null });
    const contractB = contract({ id: 2, targetKind: 'plan', planId: 6, platformId: null });
    const platforms = [
      platform({ id: 20, name: 'DLsite' }),
      platform({ id: 21, name: 'Fantia' }),
      platform({ id: 22, name: 'pixivFANBOX' })
    ];
    const defs = buildContractFilterDefs([contractA, contractB], [planA, planB], platforms, true);
    const values = setMasterFilterValue({}, 'platform', { kind: 'multi', ids: ['21'] });
    expect(applyMasterFilters([contractA, contractB], defs, values).map((x) => x.id)).toEqual([1]);
  });

  it('存在しないプランを参照する契約は無視される（クラッシュしない）', () => {
    const c = contract({ id: 1, targetKind: 'plan', planId: 999, platformId: null });
    const defs = buildContractFilterDefs([c], [], [], true);
    const platformDef = defs.find((d) => d.key === 'platform');
    if (platformDef?.kind !== 'multi') throw new Error('platform def が見つからない');
    expect(platformDef.options).toEqual([]);
  });

  it('options は絞り込み前の全契約から解決した値の和集合を platforms 一覧の順に並べる（重複なし）', () => {
    const planA = plan({ id: 5, platformIds: [20, 21] });
    // 契約に登場する順（20 → 10 → 21）と platforms 一覧の順（10 → 20 → 21）をあえてずらす
    const contractA = contract({ id: 1, targetKind: 'platform', platformId: 20, planId: null });
    const contractB = contract({ id: 2, targetKind: 'platform', platformId: 10, planId: null });
    const contractC = contract({ id: 3, targetKind: 'plan', planId: 5, platformId: null });
    const platforms = [
      platform({ id: 10, name: 'Ci-en' }),
      platform({ id: 20, name: 'DLsite' }),
      platform({ id: 21, name: 'Fantia' })
    ];
    const defs = buildContractFilterDefs(
      [contractA, contractB, contractC],
      [planA],
      platforms,
      true
    );
    const platformDef = defs.find((d) => d.key === 'platform');
    if (platformDef?.kind !== 'multi') throw new Error('platform def が見つからない');
    expect(platformDef.options).toEqual([
      { id: '10', label: 'Ci-en' },
      { id: '20', label: 'DLsite' },
      { id: '21', label: 'Fantia' }
    ]);
  });

  it('platforms 一覧に無い（削除済みの）id は末尾に回す', () => {
    const contractA = contract({ id: 1, targetKind: 'platform', platformId: 99, planId: null });
    const contractB = contract({ id: 2, targetKind: 'platform', platformId: 10, planId: null });
    const platforms = [platform({ id: 10, name: 'Ci-en' })];
    const defs = buildContractFilterDefs([contractA, contractB], [], platforms, true);
    const platformDef = defs.find((d) => d.key === 'platform');
    if (platformDef?.kind !== 'multi') throw new Error('platform def が見つからない');
    expect(platformDef.options).toEqual([
      { id: '10', label: 'Ci-en' },
      { id: '99', label: '#99' }
    ]);
  });

  it('labelsReady をそのまま渡す', () => {
    const defs = buildContractFilterDefs([], [], [], false);
    const platformDef = defs.find((d) => d.key === 'platform');
    if (platformDef?.kind !== 'multi') throw new Error('platform def が見つからない');
    expect(platformDef.labelsReady).toBe(false);
  });
});

describe('buildContractFilterDefs > amount', () => {
  it('円換算の額（currency===baseCurrency なら amount、それ以外は baseAmount）で比べる', () => {
    const jpy = contract({ id: 1, currency: 'JPY', baseCurrency: 'JPY', amount: 1000 });
    const usdWithBase = contract({
      id: 2,
      currency: 'USD',
      baseCurrency: 'JPY',
      amount: 5,
      baseAmount: 750
    });
    const defs = buildContractFilterDefs([jpy, usdWithBase], [], [], true);
    const values = setMasterFilterValue({}, 'amount', { kind: 'range', min: 500, max: 900 });
    expect(applyMasterFilters([jpy, usdWithBase], defs, values).map((c) => c.id)).toEqual([2]);
  });

  it('換算額（baseAmount）が無い外貨契約は範囲が効くと外れる', () => {
    const usdNoBase = contract({
      id: 1,
      currency: 'USD',
      baseCurrency: 'JPY',
      amount: 5,
      baseAmount: null
    });
    const defs = buildContractFilterDefs([usdNoBase], [], [], true);
    const values = setMasterFilterValue({}, 'amount', { kind: 'range', min: 0, max: 100000 });
    expect(applyMasterFilters([usdNoBase], defs, values)).toEqual([]);
  });

  it('範囲は両端を含む', () => {
    const lower = contract({ id: 1, amount: 500, baseAmount: 500 });
    const upper = contract({ id: 2, amount: 2000, baseAmount: 2000 });
    const outside = contract({ id: 3, amount: 2001, baseAmount: 2001 });
    const defs = buildContractFilterDefs([lower, upper, outside], [], [], true);
    const values = setMasterFilterValue({}, 'amount', { kind: 'range', min: 500, max: 2000 });
    expect(applyMasterFilters([lower, upper, outside], defs, values).map((c) => c.id)).toEqual([
      1, 2
    ]);
  });

  it('チップの文言は「金額: ¥500〜¥2,000」', () => {
    const defs = buildContractFilterDefs([], [], [], true);
    const values: MasterFilterValues = { amount: { kind: 'range', min: 500, max: 2000 } };
    expect(buildFilterChips(defs, values)).toEqual([
      { key: 'amount', label: '金額: ¥500〜¥2,000' }
    ]);
  });
});

describe('buildContractFilterDefs > cycle', () => {
  it('月額/年額/単発の選択肢を持つ', () => {
    const defs = buildContractFilterDefs([], [], [], true);
    const cycleDef = defs.find((d) => d.key === 'cycle');
    if (cycleDef?.kind !== 'choice') throw new Error('cycle def が見つからない');
    expect(cycleDef.options).toEqual([
      { id: 'monthly', label: '月額' },
      { id: 'yearly', label: '年額' },
      { id: 'once', label: '単発' }
    ]);
  });

  it('選んだ周期のみ残す', () => {
    const monthly = contract({ id: 1, cycle: 'monthly' });
    const once = contract({ id: 2, cycle: 'once', endedAt: null });
    const defs = buildContractFilterDefs([monthly, once], [], [], true);
    const values = setMasterFilterValue({}, 'cycle', { kind: 'choice', value: 'once' });
    expect(applyMasterFilters([monthly, once], defs, values).map((c) => c.id)).toEqual([2]);
  });
});

describe('buildContractFilterDefs > status', () => {
  it('「継続中」「終了」の選択肢を持つ', () => {
    const defs = buildContractFilterDefs([], [], [], true);
    const statusDef = defs.find((d) => d.key === 'status');
    if (statusDef?.kind !== 'choice') throw new Error('status def が見つからない');
    expect(statusDef.options).toEqual([
      { id: 'active', label: '継続中' },
      { id: 'ended', label: '終了' }
    ]);
  });

  it('継続中を選ぶと endedAt が null の契約だけ残る', () => {
    const active = contract({ id: 1, cycle: 'monthly', endedAt: null });
    const ended = contract({ id: 2, cycle: 'monthly', endedAt: '2026-06-30' });
    const defs = buildContractFilterDefs([active, ended], [], [], true);
    const values = setMasterFilterValue({}, 'status', { kind: 'choice', value: 'active' });
    expect(applyMasterFilters([active, ended], defs, values).map((c) => c.id)).toEqual([1]);
  });

  it('単発は継続中・終了のどちらを選んでも当たらない', () => {
    const once = contract({ id: 1, cycle: 'once', endedAt: null });
    const defs = buildContractFilterDefs([once], [], [], true);
    const activeValues = setMasterFilterValue({}, 'status', { kind: 'choice', value: 'active' });
    const endedValues = setMasterFilterValue({}, 'status', { kind: 'choice', value: 'ended' });
    expect(applyMasterFilters([once], defs, activeValues)).toEqual([]);
    expect(applyMasterFilters([once], defs, endedValues)).toEqual([]);
  });
});
