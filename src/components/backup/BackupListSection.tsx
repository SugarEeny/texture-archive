import { Download, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { formatSize } from '@/utils/fileUtils';
import type { BackupFileInfo } from '@/services/api/backupsApi';
import { BrandSpinner } from '@/components/common/BrandSpinner';

interface Props {
  backups: BackupFileInfo[];
  isLoading: boolean;
  /** 取得中の控えの名前。同時に何本も落とさせない */
  downloadingName: string | null;
  onDownload: (name: string) => void;
  onRestore: (name: string) => void;
}

/** サーバーに残っている控えの一覧。行ごとにダウンロードと復元 */
export function BackupListSection({
  backups,
  isLoading,
  downloadingName,
  onDownload,
  onRestore
}: Props) {
  if (isLoading) {
    return (
      <p className='flex items-center gap-2 px-4 py-6 text-sm text-muted-foreground'>
        <BrandSpinner size={14} />
        読み込んでいます
      </p>
    );
  }
  if (backups.length === 0) {
    return (
      <p className='px-4 py-6 text-center text-sm text-muted-foreground'>
        サーバーに残っている控えはありません（CSV 取り込みや一括反映の前に自動で作られます）
      </p>
    );
  }
  return (
    <ul className='divide-y divide-border'>
      {backups.map((b) => (
        <li key={b.name} className='flex items-center gap-4 px-4 py-3'>
          <div className='min-w-0 flex-1'>
            <p className='truncate text-sm font-medium'>{b.name}</p>
            <p className='mt-0.5 text-xs text-muted-foreground'>
              {new Date(b.createdAt).toLocaleString('ja-JP')} ・ {formatSize(b.bytes)}
            </p>
          </div>
          <Button
            variant='outline'
            size='sm'
            className='shrink-0 has-[>[data-slot=brand-spinner]]:px-2.5'
            disabled={downloadingName !== null}
            onClick={() => onDownload(b.name)}
          >
            {downloadingName === b.name ? <BrandSpinner size={16} /> : <Download size={14} />}
            ダウンロード
          </Button>
          <Button
            variant='outline'
            size='sm'
            className='shrink-0'
            onClick={() => onRestore(b.name)}
          >
            <RotateCcw size={14} />
            復元
          </Button>
        </li>
      ))}
    </ul>
  );
}
