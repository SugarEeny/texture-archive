import { Upload } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useContainerDropZone } from '../../add-purchase/FileSlotTabContent/useContainerDropZone';

/**
 * 追加ページの本体にファイルが無い間の入口（左列の下のカード）。
 * ファイルを入れる（形式は中身から決まる。.md だけは本体の記事の本文になる）。記事は作品形式で「記事」を選ぶ。
 */
export function ArticleEntryPanel({
  onFiles
}: {
  /** ドロップ / 選択されたファイル。本体のスロットへ渡す（.md の振り分けは呼び出し側） */
  onFiles: (files: FileList | File[]) => void;
}) {
  const { isDroppingFiles, dragHandlers } = useContainerDropZone({
    hasFiles: false,
    hasArchive: false,
    slotId: 'main',
    onFileDrop: (_slotId, files) => onFiles(files)
  });
  return (
    <div className='flex flex-1 min-h-0 flex-col gap-3 overflow-y-auto rounded-xl border border-border bg-card p-3'>
      <div
        {...dragHandlers}
        className={cn(
          'flex flex-1 flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-border px-3 py-8 text-center transition-colors',
          isDroppingFiles && 'border-primary bg-primary-soft'
        )}
      >
        <Upload
          className={cn('size-7', isDroppingFiles ? 'text-primary' : 'text-muted-foreground')}
          aria-hidden='true'
        />
        <p className='text-sm font-medium'>ファイルをここへドロップ</p>
        <Button asChild variant='outline' size='sm' className='mt-1'>
          <label className='cursor-pointer'>
            ファイルを選ぶ
            <input
              type='file'
              multiple
              hidden
              onChange={(e) => {
                if (e.target.files) onFiles(e.target.files);
                e.target.value = '';
              }}
            />
          </label>
        </Button>
      </div>
    </div>
  );
}
