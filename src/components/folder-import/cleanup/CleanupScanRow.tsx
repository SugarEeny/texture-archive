import { Checkbox } from '@/components/ui/checkbox';
import { cn } from '@/lib/utils';
import type { SourceCleanupScanDto } from '@/types/folderImport';
import { formatSize } from '@/utils/fileUtils';
import { importPathLabel } from '@/utils/folderImport/importScanSettings';

/** 見出しと行で、列の幅をそろえる。狭い画面では、名前の下に数を並べる */
export const CLEANUP_ROW =
  'grid grid-cols-[18px_minmax(0,1fr)_96px_88px_88px_88px] items-center gap-x-4 max-sm:flex max-sm:flex-wrap max-sm:gap-x-3 max-sm:gap-y-0.5';

interface Props {
  scan: SourceCleanupScanDto;
  checked: boolean;
  /** 読み取り専用・ほかの処理の実行中 */
  disabled: boolean;
  onToggle: (scanId: number) => void;
}

/** スキャンしたフォルダ 1 つ。行のどこを押しても選べる */
export function CleanupScanRow({ scan, checked, disabled, onToggle }: Props) {
  const { scanId, count, bytes, deletedCount, notImportedCount } = scan;
  const path = importPathLabel(scan.rootPath);
  const isDisabled = disabled || count === 0;
  const cells = [
    { label: '消せる', value: `${count.toLocaleString()} 件`, strong: count > 0 },
    { label: '容量', value: formatSize(bytes) },
    { label: '消去済み', value: `${deletedCount.toLocaleString()} 件` },
    { label: '未取り込み', value: `${notImportedCount.toLocaleString()} 件` }
  ];
  return (
    <li className='border-b border-border'>
      <label
        className={cn(
          CLEANUP_ROW,
          'min-h-11 py-2',
          isDisabled ? 'text-muted-foreground' : 'cursor-pointer hover:bg-accent'
        )}
      >
        <Checkbox
          aria-label={path}
          checked={checked && !isDisabled}
          disabled={isDisabled}
          onCheckedChange={() => onToggle(scanId)}
        />
        <span className='min-w-0 truncate text-sm font-semibold max-sm:flex-1'>{path}</span>
        <span aria-hidden className='hidden basis-full max-sm:block' />
        {cells.map(({ label, value, strong }) => (
          <span
            key={label}
            className={cn(
              'text-right text-sm tabular-nums max-sm:text-xs',
              strong ? 'font-semibold' : 'text-muted-foreground'
            )}
          >
            <span className='sm:sr-only'>{label} </span>
            {value}
          </span>
        ))}
      </label>
    </li>
  );
}
