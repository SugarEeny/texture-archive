import { useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import { cn } from '../../../lib/utils';

export function FullDropZone({
  slotId,
  onDrop
}: {
  slotId: string;
  onDrop: (id: string, files: File[]) => void;
}) {
  const [dragging, setDragging] = useState(false);
  const countRef = useRef(0);
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center gap-1.5 py-10 text-center h-full rounded-lg transition-colors duration-150',
        dragging && 'bg-primary/10 border-2 border-dashed border-primary'
      )}
      onDragEnter={(e) => {
        e.preventDefault();
        countRef.current++;
        setDragging(true);
      }}
      onDragOver={(e) => e.preventDefault()}
      onDragLeave={() => {
        countRef.current = Math.max(0, countRef.current - 1);
        if (!countRef.current) setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        countRef.current = 0;
        setDragging(false);
        if (e.dataTransfer.files.length) onDrop(slotId, Array.from(e.dataTransfer.files));
      }}
    >
      <div className={cn('contents', dragging && 'pointer-events-none')}>
        <Upload className={cn('w-8 h-8', dragging ? 'text-primary' : 'text-muted-foreground')} />
        <p
          className={cn('text-sm', dragging ? 'text-primary font-medium' : 'text-muted-foreground')}
        >
          作品ファイルを
          <br />
          ドラッグ&ドロップ
        </p>
        {!dragging && (
          <label className='text-sm text-primary hover:underline cursor-pointer mt-0.5'>
            またはファイルを選択
            <input
              type='file'
              multiple
              hidden
              onChange={(e) => {
                if (e.target.files) onDrop(slotId, Array.from(e.target.files));
                e.target.value = '';
              }}
            />
          </label>
        )}
      </div>
    </div>
  );
}
