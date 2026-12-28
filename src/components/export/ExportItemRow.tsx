import React from 'react';
import { Download, TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { BrandSpinner } from '@/components/common/BrandSpinner';
import type { ExportItem } from './exportItems';

interface ExportItemRowProps {
  item: ExportItem;
  /** この種目を取得中 */
  isDownloading: boolean;
  /** 他の種目を取得中でも押せなくする（同時実行させない） */
  disabled: boolean;
  onDownload: () => void;
}

export const ExportItemRow: React.FC<ExportItemRowProps> = ({
  item,
  isDownloading,
  disabled,
  onDownload
}) => {
  const Icon = item.icon;
  return (
    <div className='flex items-center gap-4 px-4 py-4'>
      <span className='flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground'>
        <Icon size={18} />
      </span>
      <div className='min-w-0 flex-1'>
        <p className='truncate text-sm font-medium'>{item.label}</p>
        <p className='mt-0.5 text-xs text-muted-foreground'>{item.description}</p>
        {item.caution && (
          <p className='mt-1 flex items-center gap-1 text-xs text-warning'>
            <TriangleAlert size={12} className='shrink-0' />
            {item.caution}
          </p>
        )}
      </div>
      <Button
        variant='secondary'
        size='sm'
        className='shrink-0 has-[>[data-slot=brand-spinner]]:px-2.5'
        disabled={disabled}
        onClick={onDownload}
      >
        {isDownloading ? (
          <>
            <BrandSpinner size={16} />
            生成中…
          </>
        ) : (
          <>
            <Download size={14} />
            ダウンロード
          </>
        )}
      </Button>
    </div>
  );
};
