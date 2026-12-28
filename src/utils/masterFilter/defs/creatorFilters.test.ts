import { describe, it, expect } from 'vitest';
import { buildCreatorFilterDefs } from './creatorFilters';
import { applyMasterFilters, setMasterFilterValue } from '../applyMasterFilters';
import { buildFilterChips } from '../masterFilterLabels';
import type { MasterFilterValues } from '../types';
import type { CreatorWithUsage, EntityLink } from '@/services/api';

const creatorTypes = [
  { id: 'illustrator', name: 'イラスト' },
  { id: 'voice', name: '声優' },
  { id: 'author', name: '作者' }
];

function creator(overrides: Partial<CreatorWithUsage> = {}): CreatorWithUsage {
  return {
    id: 1,
    name: 'テスト',
    distinguishingText: null,
    iconPath: null,
    coverPath: null,
    usageCount: 1,
    links: [],
    aliases: [],
    adult: null,
    roleIds: [],
    ...overrides
  };
}

const link: EntityLink = {
  id: 1,
  url: 'https://example.com',
  label: null,
  sortOrder: 0,
  platform: null,
  resolvedBy: null
};

describe('buildCreatorFilterDefs', () => {
  it('役割 def の options は creatorTypes の順・ラベルを持つ', () => {
    const defs = buildCreatorFilterDefs(creatorTypes, true);
    const rolesDef = defs.find((d) => d.key === 'roles');
    if (rolesDef?.kind !== 'multi') throw new Error('roles def が見つからない');
    expect(rolesDef.options).toEqual([
      { id: 'illustrator', label: 'イラスト' },
      { id: 'voice', label: '声優' },
      { id: 'author', label: '作者' }
    ]);
  });

  it('役割: resolveLabel は creatorTypes から引き、無ければ null', () => {
    const defs = buildCreatorFilterDefs(creatorTypes, true);
    const rolesDef = defs.find((d) => d.key === 'roles');
    if (rolesDef?.kind !== 'multi') throw new Error('roles def が見つからない');
    expect(rolesDef.resolveLabel('voice')).toBe('声優');
    expect(rolesDef.resolveLabel('ghost')).toBeNull();
  });

  it('役割: labelsReady をそのまま渡す', () => {
    const defs = buildCreatorFilterDefs(creatorTypes, false);
    const rolesDef = defs.find((d) => d.key === 'roles');
    if (rolesDef?.kind !== 'multi') throw new Error('roles def が見つからない');
    expect(rolesDef.labelsReady).toBe(false);
  });

  it('役割: applyMasterFilters と組み合わせて roleIds で絞れる', () => {
    const defs = buildCreatorFilterDefs(creatorTypes, true);
    const items = [
      creator({ id: 1, roleIds: ['illustrator'] }),
      creator({ id: 2, roleIds: ['voice'] }),
      creator({ id: 3, roleIds: [] })
    ];
    const values = setMasterFilterValue({}, 'roles', { kind: 'multi', ids: ['illustrator'] });
    expect(applyMasterFilters(items, defs, values).map((c) => c.id)).toEqual([1]);
  });

  it('別名: aliases が1件以上あれば「あり」側に一致する', () => {
    const defs = buildCreatorFilterDefs(creatorTypes, true);
    const items = [creator({ id: 1, aliases: ['別名'] }), creator({ id: 2, aliases: [] })];
    const values = setMasterFilterValue({}, 'alias', { kind: 'presence', value: 'yes' });
    expect(applyMasterFilters(items, defs, values).map((c) => c.id)).toEqual([1]);
  });

  it('外部リンク: links が1件以上あれば「あり」側に一致する', () => {
    const defs = buildCreatorFilterDefs(creatorTypes, true);
    const items = [creator({ id: 1, links: [link] }), creator({ id: 2, links: [] })];
    const values = setMasterFilterValue({}, 'links', { kind: 'presence', value: 'yes' });
    expect(applyMasterFilters(items, defs, values).map((c) => c.id)).toEqual([1]);
  });

  it('アイコン: iconPath が非 null なら「あり」側に一致する', () => {
    const defs = buildCreatorFilterDefs(creatorTypes, true);
    const items = [creator({ id: 1, iconPath: '/x.png' }), creator({ id: 2, iconPath: null })];
    const values = setMasterFilterValue({}, 'icon', { kind: 'presence', value: 'yes' });
    expect(applyMasterFilters(items, defs, values).map((c) => c.id)).toEqual([1]);
  });

  // creatorDisplayLabel と同じ規則: 空白だけの区別用テキストは「無い」扱い
  it('区別用テキスト: 空白だけは「なし」側になる', () => {
    const defs = buildCreatorFilterDefs(creatorTypes, true);
    const items = [
      creator({ id: 1, distinguishingText: '声優' }),
      creator({ id: 2, distinguishingText: '   ' }),
      creator({ id: 3, distinguishingText: null })
    ];
    const values = setMasterFilterValue({}, 'distinguishing', { kind: 'presence', value: 'no' });
    expect(applyMasterFilters(items, defs, values).map((c) => c.id)).toEqual([2, 3]);
  });

  it('未使用のみ: usageCount === 0 の行だけ残す', () => {
    const defs = buildCreatorFilterDefs(creatorTypes, true);
    const items = [creator({ id: 1, usageCount: 0 }), creator({ id: 2, usageCount: 3 })];
    const values: MasterFilterValues = { unused: { kind: 'only' } };
    expect(applyMasterFilters(items, defs, values).map((c) => c.id)).toEqual([1]);
  });

  it('成人向け: 選択肢は あり / なし / 未設定 の順で、キーは「区別用テキスト」の後・「未使用のみ」の前', () => {
    const defs = buildCreatorFilterDefs(creatorTypes, true);
    const keys = defs.map((d) => d.key);
    expect(keys.indexOf('adult')).toBe(keys.indexOf('distinguishing') + 1);
    expect(keys.indexOf('adult')).toBe(keys.indexOf('unused') - 1);
    const def = defs.find((d) => d.key === 'adult');
    if (def?.kind !== 'choice') throw new Error('adult def が見つからない');
    expect(def.options).toEqual([
      { id: 'yes', label: 'あり' },
      { id: 'no', label: 'なし' },
      { id: 'unset', label: '未設定' }
    ]);
  });

  it('成人向け: true / false / null をそれぞれ yes / no / unset で絞れる', () => {
    const defs = buildCreatorFilterDefs(creatorTypes, true);
    const items = [
      creator({ id: 1, adult: true }),
      creator({ id: 2, adult: false }),
      creator({ id: 3, adult: null })
    ];
    const pick = (value: string) =>
      applyMasterFilters(
        items,
        defs,
        setMasterFilterValue({}, 'adult', { kind: 'choice', value })
      ).map((c) => c.id);
    expect(pick('yes')).toEqual([1]);
    expect(pick('no')).toEqual([2]);
    expect(pick('unset')).toEqual([3]);
  });

  it('成人向け: チップの文言は「成人向け: あり」', () => {
    const defs = buildCreatorFilterDefs(creatorTypes, true);
    const values: MasterFilterValues = { adult: { kind: 'choice', value: 'yes' } };
    expect(buildFilterChips(defs, values)).toEqual([{ key: 'adult', label: '成人向け: あり' }]);
  });
});
