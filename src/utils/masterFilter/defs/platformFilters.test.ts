import { describe, it, expect } from 'vitest';
import { buildPlatformFilterDefs } from './platformFilters';
import { applyMasterFilters, setMasterFilterValue } from '../applyMasterFilters';
import type { PlatformWithUsage } from '@/services/api';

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

describe('buildPlatformFilterDefs', () => {
  it('種類 def の options は 購入/サブスクリプション/ソーシャルメディア の順', () => {
    const defs = buildPlatformFilterDefs();
    const typeDef = defs.find((d) => d.key === 'type');
    if (typeDef?.kind !== 'multi') throw new Error('type def が見つからない');
    expect(typeDef.options).toEqual([
      { id: 'purchase', label: '購入' },
      { id: 'subscription', label: 'サブスクリプション' },
      { id: 'social_media', label: 'ソーシャルメディア' }
    ]);
  });

  it('種類: resolveLabel は既知の type をラベルへ、未知は null', () => {
    const defs = buildPlatformFilterDefs();
    const typeDef = defs.find((d) => d.key === 'type');
    if (typeDef?.kind !== 'multi') throw new Error('type def が見つからない');
    expect(typeDef.resolveLabel('subscription')).toBe('サブスクリプション');
    expect(typeDef.resolveLabel('ghost')).toBeNull();
  });

  it('種類: applyMasterFilters と組み合わせて type で絞れる', () => {
    const defs = buildPlatformFilterDefs();
    const items = [
      platform({ id: 1, type: 'purchase' }),
      platform({ id: 2, type: 'subscription' }),
      platform({ id: 3, type: 'social_media' })
    ];
    const values = setMasterFilterValue({}, 'type', { kind: 'multi', ids: ['subscription'] });
    expect(applyMasterFilters(items, defs, values).map((p) => p.id)).toEqual([2]);
  });

  it('ドメイン: domains が1件以上あれば「あり」側に一致する', () => {
    const defs = buildPlatformFilterDefs();
    const items = [platform({ id: 1, domains: ['dlsite.com'] }), platform({ id: 2, domains: [] })];
    const values = setMasterFilterValue({}, 'domains', { kind: 'presence', value: 'yes' });
    expect(applyMasterFilters(items, defs, values).map((p) => p.id)).toEqual([1]);
  });

  it('アイコン: iconPath が非 null なら「あり」側に一致する', () => {
    const defs = buildPlatformFilterDefs();
    const items = [platform({ id: 1, iconPath: '/x.png' }), platform({ id: 2, iconPath: null })];
    const values = setMasterFilterValue({}, 'icon', { kind: 'presence', value: 'yes' });
    expect(applyMasterFilters(items, defs, values).map((p) => p.id)).toEqual([1]);
  });

  it('未使用のみ: usageCount === 0 の行だけ残す', () => {
    const defs = buildPlatformFilterDefs();
    const items = [platform({ id: 1, usageCount: 0 }), platform({ id: 2, usageCount: 3 })];
    const values = { unused: { kind: 'only' as const } };
    expect(applyMasterFilters(items, defs, values).map((p) => p.id)).toEqual([1]);
  });

  it('仮登録のみ: provisional の行だけ残す', () => {
    const defs = buildPlatformFilterDefs();
    const items = [platform({ id: 1, provisional: true }), platform({ id: 2 })];
    const values = { provisional: { kind: 'only' as const } };
    expect(applyMasterFilters(items, defs, values).map((p) => p.id)).toEqual([1]);
  });
});
