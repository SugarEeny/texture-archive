import { cn } from '@/lib/utils';
import type { FolderImportItemDto } from '@/types/folderImport';
import { importItemBadge, type ImportBadgeTone } from '@/utils/folderImport/importItemView';

const TONE_CLASS: Record<ImportBadgeTone, string> = {
  normal: 'bg-muted text-muted-foreground',
  warning: 'border border-warning text-warning',
  waiting: 'border border-dashed border-border text-muted-foreground',
  error: 'border border-destructive text-destructive'
};

/** 照合の区分と状態の札 */
export function ImportItemBadge({ item }: { item: FolderImportItemDto }) {
  const { label, tone } = importItemBadge(item);
  return (
    <span
      className={cn(
        'inline-flex h-5.5 shrink-0 items-center whitespace-nowrap rounded-full px-2 text-[11px] font-medium',
        TONE_CLASS[tone]
      )}
    >
      {label}
    </span>
  );
}
