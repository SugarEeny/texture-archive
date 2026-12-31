import { Button } from '@/components/ui/button';
import { useMasterData } from '@/contexts/useMasterData';
import type { FolderImportScanDto } from '@/types/folderImport';
import {
  IMPORT_ROUTE_LABELS,
  importPathLabel,
  scanProgress
} from '@/utils/folderImport/importScanSettings';
import { Eyebrow } from '../Eyebrow';

interface Props {
  scans: readonly FolderImportScanDto[];
  onOpen: (scanId: number) => void;
}

/** これまでに走査したフォルダと、どこまで決まったか */
export function ImportScanHistory({ scans, onOpen }: Props) {
  const { contentTypes, platforms } = useMasterData();
  if (scans.length === 0) return null;
  return (
    <section className='flex flex-col gap-2'>
      <Eyebrow>これまでのスキャン</Eyebrow>
      <ul>
        {scans.map((scan) => {
          const { percent, label } = scanProgress(scan);
          const typeName = contentTypes.find((type) => type.id === scan.contentTypeId)?.name;
          const platformName = platforms.find(({ id }) => id === String(scan.platformId))?.name;
          return (
            <li
              key={scan.id}
              className='flex min-h-11 flex-wrap items-center gap-x-4 gap-y-1 border-t border-border py-2'
            >
              <span className='min-w-0 flex-1 basis-48 truncate text-sm font-semibold'>
                {importPathLabel(scan.rootPath)}
              </span>
              <span className='text-xs font-medium text-muted-foreground'>
                {typeName ?? scan.contentTypeId} ・ {IMPORT_ROUTE_LABELS[scan.route]} ・{' '}
                {scan.platformId === null ? (
                  <span className='text-warning'>プラットフォーム未選択</span>
                ) : (
                  (platformName ?? '削除されたプラットフォーム')
                )}{' '}
                ・ {scan.itemCount.toLocaleString()} 件
              </span>
              {scan.status === 'failed' ? (
                <span className='text-xs font-medium text-destructive'>
                  {scan.errorMessage ?? 'スキャンが途中で止まりました'}
                </span>
              ) : (
                <span className='flex items-center gap-2 text-xs font-medium tabular-nums'>
                  <span aria-hidden className='h-1.5 w-24 overflow-hidden rounded-full bg-muted'>
                    <span
                      className='block h-full rounded-full bg-primary'
                      style={{ width: `${percent}%` }}
                    />
                  </span>
                  {label}
                </span>
              )}
              <Button type='button' variant='ghost' size='sm' onClick={() => onOpen(scan.id)}>
                結果を開く
              </Button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
