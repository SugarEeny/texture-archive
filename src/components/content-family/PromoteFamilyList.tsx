import { cn } from '@/lib/utils';
import type { PromotePreviewRow } from '../../utils/promotePreview';

interface Props {
  heading: string;
  rows: PromotePreviewRow[];
}

/** 入れ替え前 / 入れ替え後の家族の並び（確認ダイアログの片側） */
export function PromoteFamilyList({ heading, rows }: Props) {
  return (
    <div className='min-w-0 flex-1 space-y-2'>
      <span className='text-xs font-semibold text-muted-foreground'>{heading}</span>
      <ul className='space-y-1'>
        {rows.map((row) => (
          <li
            key={row.id}
            className={cn(
              'flex items-center gap-3 rounded-lg px-3 py-2',
              row.isNew ? 'bg-primary-soft' : 'bg-muted'
            )}
          >
            <span
              className={cn(
                'w-11 shrink-0 text-xs font-semibold',
                row.isNew ? 'text-primary' : 'text-muted-foreground'
              )}
            >
              {row.role}
            </span>
            <span className='min-w-0'>
              <span className='block truncate text-sm font-semibold'>{row.name}</span>
              <span className='block truncate text-xs text-muted-foreground'>{row.detail}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
