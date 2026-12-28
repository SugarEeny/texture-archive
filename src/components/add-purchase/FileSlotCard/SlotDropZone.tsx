import { Upload } from 'lucide-react';
import type { FileSlot } from '../../../utils/fileUtils';

interface Props {
  slot: FileSlot;
  onFileDrop: (slotId: string, files: FileList | File[]) => void;
}

export function SlotDropZone({ slot, onFileDrop }: Props) {
  return (
    <div className='flex flex-col items-center justify-center gap-1.5 py-6 text-center'>
      <Upload className='w-6 h-6 text-muted-foreground' />
      <p className='text-xs text-muted-foreground'>ドラッグ＆ドロップ</p>
      <label className='text-xs text-primary hover:underline cursor-pointer mt-0.5'>
        またはファイルを選択
        <input
          type='file'
          multiple
          hidden
          onChange={(e) => {
            if (e.target.files) onFileDrop(slot.id, e.target.files);
            e.target.value = '';
          }}
        />
      </label>
    </div>
  );
}
