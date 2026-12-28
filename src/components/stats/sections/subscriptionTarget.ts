import type { StatsContractTargetKind } from '../../../services/api';

const TARGET_LABEL: Record<StatsContractTargetKind, string> = {
  plan: 'プラン',
  platform: 'プラットフォーム'
};

/**
 * 契約対象の種別名。
 *
 * **`targetId` はプラン表とプラットフォーム表で独立した連番**なので、種別を添えないと
 * 同じ番号の別物が同じものに見える。バッジを置ける場所では
 * {@link SubscriptionTargetBadge}、置けない場所（title 属性など）ではこちらを使う。
 *
 * コンポーネントと同居させないのは fast refresh の都合（`react-refresh/only-export-components`）。
 */
export function subscriptionTargetLabel(kind: StatsContractTargetKind): string {
  return TARGET_LABEL[kind];
}
