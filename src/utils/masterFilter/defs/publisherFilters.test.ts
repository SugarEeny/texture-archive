import { describe, it, expect } from 'vitest';
import { buildPublisherFilterDefs } from './publisherFilters';
import { applyMasterFilters, setMasterFilterValue } from '../applyMasterFilters';
import type { PublisherWithUsage, EntityLink } from '@/services/api';

function publisher(overrides: Partial<PublisherWithUsage> = {}): PublisherWithUsage {
  return {
    id: 1,
    name: 'テスト出版社',
    nameReading: null,
    iconPath: null,
    usageCount: 1,
    links: [],
    aliases: [],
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

describe('buildPublisherFilterDefs', () => {
  it('別名: aliases が1件以上あれば「あり」側に一致する', () => {
    const defs = buildPublisherFilterDefs();
    const items = [publisher({ id: 1, aliases: ['別名'] }), publisher({ id: 2, aliases: [] })];
    const values = setMasterFilterValue({}, 'alias', { kind: 'presence', value: 'yes' });
    expect(applyMasterFilters(items, defs, values).map((p) => p.id)).toEqual([1]);
  });

  it('外部リンク: links が1件以上あれば「あり」側に一致する', () => {
    const defs = buildPublisherFilterDefs();
    const items = [publisher({ id: 1, links: [link] }), publisher({ id: 2, links: [] })];
    const values = setMasterFilterValue({}, 'links', { kind: 'presence', value: 'yes' });
    expect(applyMasterFilters(items, defs, values).map((p) => p.id)).toEqual([1]);
  });

  it('アイコン: iconPath が非 null なら「あり」側に一致する', () => {
    const defs = buildPublisherFilterDefs();
    const items = [publisher({ id: 1, iconPath: '/x.png' }), publisher({ id: 2, iconPath: null })];
    const values = setMasterFilterValue({}, 'icon', { kind: 'presence', value: 'yes' });
    expect(applyMasterFilters(items, defs, values).map((p) => p.id)).toEqual([1]);
  });

  it('未使用のみ: usageCount === 0 の行だけ残す', () => {
    const defs = buildPublisherFilterDefs();
    const items = [publisher({ id: 1, usageCount: 0 }), publisher({ id: 2, usageCount: 3 })];
    const values = { unused: { kind: 'only' as const } };
    expect(applyMasterFilters(items, defs, values).map((p) => p.id)).toEqual([1]);
  });
});
