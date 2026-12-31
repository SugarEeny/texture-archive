import { TabChip } from '@/components/common/TabChip';
import type { FolderImportCountsDto, FolderImportFilterKind } from '@/types/folderImport';
import { IMPORT_KIND_LABELS } from '@/utils/folderImport/importItemView';

const KINDS = Object.keys(IMPORT_KIND_LABELS) as FolderImportFilterKind[];

interface Props {
  kind: FolderImportFilterKind;
  counts: FolderImportCountsDto | null;
  onChange: (kind: FolderImportFilterKind) => void;
}

/** 照合の区分。SP では横に流す */
export function MatchKindTabs({ kind, counts, onChange }: Props) {
  return (
    <div role='tablist' aria-label='照合の区分' className='flex gap-1 overflow-x-auto'>
      {KINDS.map((value) => (
        <TabChip
          key={value}
          label={IMPORT_KIND_LABELS[value]}
          count={counts?.byKind[value]}
          active={value === kind}
          onSelect={() => onChange(value)}
        />
      ))}
    </div>
  );
}
