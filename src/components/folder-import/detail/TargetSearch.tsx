import { useState } from 'react';
import { BrandSpinner } from '@/components/common/BrandSpinner';
import { InboxSearchInput } from '@/components/inbox/InboxSearchInput';
import { Button } from '@/components/ui/button';
import { useLoaded } from '@/hooks/folderImport/useLoaded';
import { api } from '@/services/api';
import type { FolderImportTargetDto } from '@/types/folderImport';
import { importTargetKey } from '@/utils/folderImport/importItemView';
import { TargetChoiceList } from './TargetChoiceList';

interface Props {
  itemId: number;
  initialQuery: string;
  onPick: (target: FolderImportTargetDto) => void;
  disabled: boolean;
}

/** 候補に無い相手を、題名か ID で探す。開くまでは検索しない */
export function TargetSearch({ itemId, initialQuery, onPick, disabled }: Props) {
  const [q, setQ] = useState<string | null>(null);
  const { data, isLoading, error } = useLoaded(q ? `${itemId}:${q}` : null, () =>
    api.searchFolderImportTargets(itemId, q ?? '')
  );
  if (q === null) {
    return (
      <Button
        type='button'
        variant='ghost'
        size='sm'
        disabled={disabled}
        onClick={() => setQ(initialQuery)}
      >
        別の作品を検索
      </Button>
    );
  }
  const handleChange = (key: string) => {
    const picked = data?.find((target) => importTargetKey(target) === key);
    if (picked) onPick(picked);
  };
  return (
    <div className='flex w-full flex-col gap-2'>
      <InboxSearchInput q={q} onCommit={setQ} placeholder='題名か ID で検索' />
      {isLoading && <BrandSpinner size={16} className='text-muted-foreground' />}
      {error !== null && <p className='text-xs font-medium text-destructive'>{error}</p>}
      {data !== null && data.length === 0 && (
        <p className='text-xs font-medium text-muted-foreground'>
          ファイルの無い作品と採録の中には見つかりません
        </p>
      )}
      {data !== null && data.length > 0 && (
        <TargetChoiceList choices={data} value={null} onChange={handleChange} disabled={disabled} />
      )}
    </div>
  );
}
