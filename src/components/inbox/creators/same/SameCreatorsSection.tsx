import { useState } from 'react';
import { Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { EntityMergeDialog } from '@/components/master/EntityMergeDialog/EntityMergeDialog';
import type { useSameCreators } from '@/hooks/inbox/creators/useSameCreators';
import { api } from '@/services/api';
import type { SameCreatorDto, SameCreatorGroupDto } from '@/services/api/inboxSameCreatorsApi';
import type { MergeCandidateEntity } from '@/utils/entityMerge';
import { SameCreatorsDrawer } from './SameCreatorsDrawer';

interface Props {
  same: ReturnType<typeof useSameCreators>;
  /** 統合が済んだ（クリエイターが 1 人減った）。組はここで取り直すので、ほかの一覧とマスタの取り直しに使う */
  onMerged: () => void;
}

const toCandidate = ({
  accounts: _accounts,
  ...creator
}: SameCreatorDto): MergeCandidateEntity => ({
  ...creator,
  aliases: []
});

/** 「同じ人かもしれない組」の帯と、そこから開くドロワー・統合ダイアログ（承認済みデザイン案 B） */
export function SameCreatorsSection({ same, onMerged }: Props) {
  const [view, setView] = useState<'groups' | 'separated' | null>(null);
  const [merging, setMerging] = useState<SameCreatorGroupDto | null>(null);
  const { groups, separated } = same;
  // 組は件数の多い順。多い人を残し、いちばん少ない人から順にまとめる
  const candidates = merging?.creators.map(toCandidate) ?? [];
  const from = candidates.at(-1);

  return (
    <>
      {groups.length > 0 ? (
        <div className='mb-2 flex items-center gap-3 rounded-xl border border-warning bg-card py-1 pr-1 pl-3 lg:order-first lg:mb-4 lg:px-3 lg:py-2'>
          <Users aria-hidden className='size-4 shrink-0 text-warning' />
          <p className='shrink-0 text-sm font-semibold'>
            同じ人かもしれない組が {groups.length.toLocaleString()} 組
          </p>
          <p className='min-w-0 truncate text-xs font-medium text-muted-foreground max-lg:hidden'>
            サイトのプロフィールのリンクが手がかりです。統合するかは 1 組ずつ決めます
          </p>
          <Button
            type='button'
            variant='outline'
            size='sm'
            onClick={() => setView('groups')}
            className='ml-auto text-xs max-lg:h-10'
          >
            確かめる
          </Button>
        </div>
      ) : (
        separated.length > 0 && (
          <Button
            type='button'
            variant='ghost'
            size='sm'
            onClick={() => setView('separated')}
            className='mb-2 self-start text-xs text-muted-foreground max-lg:h-10 lg:order-first'
          >
            「別の人」にした組 {separated.length.toLocaleString()}
          </Button>
        )
      )}
      <SameCreatorsDrawer view={view} onViewChange={setView} same={same} onMerge={setMerging} />
      {from && (
        <EntityMergeDialog
          key={from.id}
          open
          onOpenChange={(open) => {
            if (!open) setMerging(null);
          }}
          layer='stacked'
          kind='creator'
          from={from}
          candidates={candidates}
          initialToId={candidates[0]?.id}
          onPreview={(body) => api.previewEntityMerge('creator', body)}
          onApply={async (body) => {
            const result = await api.applyEntityMerge('creator', body);
            same.reload();
            onMerged();
            return result;
          }}
        />
      )}
    </>
  );
}
