import type { PlatformWithUsage } from '@/services/api';
import type { MasterFilterDef } from '../types';
import {
  PLATFORM_TYPE_LABELS,
  PLATFORM_TYPE_ORDER,
  platformTypeLabelOf
} from '@/utils/platformTypeLabels';

/** プラットフォーム一覧の絞り込み条件定義。文言はクリエイター（creatorFilters.ts）と揃える */
export function buildPlatformFilterDefs(): MasterFilterDef<PlatformWithUsage>[] {
  return [
    {
      kind: 'multi',
      key: 'type',
      label: '種類',
      options: PLATFORM_TYPE_ORDER.map((type) => ({ id: type, label: PLATFORM_TYPE_LABELS[type] })),
      resolveLabel: platformTypeLabelOf,
      valuesOf: (p) => [p.type]
    },
    {
      kind: 'presence',
      key: 'domains',
      label: 'ドメイン',
      has: (p) => p.domains.length > 0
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
    },
    {
      kind: 'only',
      key: 'provisional',
      label: '仮登録のみ',
      test: (p) => p.provisional
    }
  ];
}
