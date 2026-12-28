import type { SeriesWithUsage } from '@/services/api';
import type { MasterFilterDef } from '../types';

/** シリーズ一覧の絞り込み条件定義。文言はクリエイター（creatorFilters.ts）と揃える */
export function buildSeriesFilterDefs(): MasterFilterDef<SeriesWithUsage>[] {
  return [
    {
      kind: 'presence',
      key: 'alias',
      label: '別名',
      has: (s) => s.aliases.length > 0
    },
    {
      kind: 'only',
      key: 'unused',
      label: '未使用のみ',
      test: (s) => s.usageCount === 0
    }
  ];
}
