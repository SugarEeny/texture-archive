import { useMemo } from 'react';
import { EntityMergeDialog } from '@/components/master/EntityMergeDialog/EntityMergeDialog';
import { api } from '@/services/api';
import type { PlatformWithUsage } from '@/services/api';
import { toPlatformMergeCandidate } from '@/utils/entityMerge';

interface Props {
  /** 統合で消える側（「統合…」を選んだ行） */
  from: PlatformWithUsage;
  platforms: PlatformWithUsage[];
  onClose: () => void;
  /** 一覧と、作品フォームの選択肢（マスタ）の再読み込み（usePlatforms の refresh） */
  refresh: () => Promise<void>;
}

/** プラットフォームの統合 */
export function PlatformMergeDialog({ from, platforms, onClose, refresh }: Props) {
  const candidates = useMemo(() => platforms.map(toPlatformMergeCandidate), [platforms]);

  return (
    <EntityMergeDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      kind='platform'
      from={toPlatformMergeCandidate(from)}
      candidates={candidates}
      onPreview={(body) => api.previewEntityMerge('platform', body)}
      onApply={async (body) => {
        const result = await api.applyEntityMerge('platform', body);
        await refresh();
        return result;
      }}
    />
  );
}
