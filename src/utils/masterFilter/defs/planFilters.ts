import type { MasterData, PlatformWithUsage, SubscriptionPlanWithUsage } from '@/services/api';
import { creatorDisplayLabel } from '@/utils/creatorDisplayLabel';
import type { MasterFilterDef } from '../types';

/** 作者・作品のプラットフォームはそれぞれ別のマスタから取得完了時期が違うため、別々に受け取る */
export interface PlanFilterLabelsReady {
  author: boolean;
  platform: boolean;
}

/**
 * サブスクプラン一覧の絞り込み条件定義。
 * 作者・作品のプラットフォームの候補（options）は、絞り込み前の全 plans から作る
 * （既に絞り込まれた候補だけを出すと、選んだ端から他の選択肢が消えてしまうため）。
 */
export function buildPlanFilterDefs(
  plans: readonly SubscriptionPlanWithUsage[],
  creators: MasterData['creatorsWithId'],
  platforms: readonly PlatformWithUsage[],
  labelsReady: PlanFilterLabelsReady
): MasterFilterDef<SubscriptionPlanWithUsage>[] {
  const resolveAuthorLabel = (id: string): string | null => {
    const creator = creators.find((c) => String(c.id) === id);
    return creator ? creatorDisplayLabel(creator) : null;
  };
  const authorIds = Array.from(new Set(plans.map((p) => String(p.authorId))));
  const authorOptions = authorIds
    .map((id) => ({ id, label: resolveAuthorLabel(id) ?? id }))
    .sort((a, b) => a.label.localeCompare(b.label, 'ja'));

  const resolvePlatformLabel = (id: string): string | null => {
    const platform = platforms.find((pf) => String(pf.id) === id);
    return platform ? platform.name : null;
  };
  const planPlatformIds = new Set(plans.flatMap((p) => p.platformIds.map(String)));
  const platformOptions = platforms
    .filter((pf) => planPlatformIds.has(String(pf.id)))
    .map((pf) => ({ id: String(pf.id), label: pf.name }));

  return [
    {
      kind: 'multi',
      key: 'author',
      label: '作者',
      options: authorOptions,
      resolveLabel: resolveAuthorLabel,
      valuesOf: (p) => [String(p.authorId)],
      searchable: true,
      labelsReady: labelsReady.author
    },
    {
      kind: 'choice',
      key: 'status',
      label: '状態',
      options: [
        { id: 'active', label: '有効' },
        { id: 'archived', label: '廃止済み' }
      ],
      valueOf: (p) => (p.archivedAt ? 'archived' : 'active')
    },
    {
      kind: 'multi',
      key: 'platform',
      label: '作品のプラットフォーム',
      options: platformOptions,
      resolveLabel: resolvePlatformLabel,
      valuesOf: (p) => p.platformIds.map(String),
      allowMatchAll: true,
      labelsReady: labelsReady.platform
    },
    {
      kind: 'only',
      key: 'unused',
      label: '未使用のみ',
      test: (p) => p.usageCount === 0
    }
  ];
}
