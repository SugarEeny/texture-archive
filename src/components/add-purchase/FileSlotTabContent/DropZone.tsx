import { Upload } from 'lucide-react';
import { cn } from '@/lib/utils';

export function DropZone({
  slotId,
  onFileDrop,
  isDragging
}: {
  slotId: string;
  onFileDrop: (slotId: string, files: FileList | File[]) => void;
  isDragging: boolean;
}) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center gap-1.5 py-10 text-center h-full rounded-lg transition-colors duration-150',
        isDragging && 'bg-primary/10 border-2 border-dashed border-primary'
      )}
    >
      {/* isDragging 中は子要素への drag イベント到達を防ぎ、ガタつきを防止（contents でレイアウト透過） */}
      <div className={cn('contents', isDragging && 'pointer-events-none')}>
        <Upload className={cn('w-8 h-8', isDragging ? 'text-primary' : 'text-muted-foreground')} />
        <p
          className={cn(
            'text-sm',
            isDragging ? 'text-primary font-medium' : 'text-muted-foreground'
          )}
        >
          作品ファイルを
          <br />
          ドラッグ&ドロップ
        </p>
        {!isDragging && (
          <label className='text-sm text-primary hover:underline cursor-pointer mt-0.5'>
            またはファイルを選択
            <input
              type='file'
              multiple
              hidden
              onChange={(e) => {
                if (e.target.files) onFileDrop(slotId, e.target.files);
                e.target.value = '';
              }}
            />
          </label>
        )}
      </div>
    </div>
  );
}
