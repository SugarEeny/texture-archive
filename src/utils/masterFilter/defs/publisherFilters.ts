import type { PublisherWithUsage } from '@/services/api';
import type { MasterFilterDef } from '../types';

/** 出版社一覧の絞り込み条件定義。文言はクリエイター（creatorFilters.ts）と揃える */
export function buildPublisherFilterDefs(): MasterFilterDef<PublisherWithUsage>[] {
  return [
    {
      kind: 'presence',
      key: 'alias',
      label: '別名',
      has: (p) => p.aliases.length > 0
    },
    {
      kind: 'presence',
      key: 'links',
      label: '外部リンク',
      has: (p) => p.links.length > 0
    },
    {
      kind: 'presence',
      key: 'icon',
      label: 'アイコン',
      has: (p) => p.iconPath !== null
    },
    {
      kind: 'only',
      key: 'unused',
      label: '未使用のみ',
      test: (p) => p.usageCount === 0
    }
  ];
}
