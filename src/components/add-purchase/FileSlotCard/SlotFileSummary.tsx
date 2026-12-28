import { Upload, FileText, Archive, X, List } from 'lucide-react';
import type { FileSlot } from '../../../utils/fileUtils';

interface Props {
  slot: FileSlot;
  firstPreview: string | undefined;
  hasArchive: boolean;
  typeLabel: string;
  zipEntryCount: number | null;
  totalSize: string;
  onOpenModal: () => void;
  onClearFiles: (slotId: string) => void;
  onFileDrop: (slotId: string, files: FileList | File[]) => void;
}

export function SlotFileSummary({
  slot,
  firstPreview,
  hasArchive,
  typeLabel,
  zipEntryCount,
  totalSize,
  onOpenModal,
  onClearFiles,
  onFileDrop
}: Props) {
  return (
    <>
      <div
        className='flex items-center gap-3 px-3 py-3 hover:bg-accent transition-colors cursor-pointer'
        onDoubleClick={(e) => {
          e.stopPropagation();
          onOpenModal();
        }}
      >
        <div className='w-16 h-16 shrink-0 overflow-hidden rounded-sm bg-muted flex items-center justify-center'>
          {firstPreview ? (
            <img src={firstPreview} alt='' className='w-full h-full object-contain' />
          ) : hasArchive ? (
            <Archive className='w-7 h-7 text-muted-foreground' />
          ) : (
            <FileText className='w-7 h-7 text-muted-foreground' />
          )}
        </div>
        <div className='flex-1 min-w-0 space-y-1'>
          <span className='inline-block text-xs font-medium px-2 py-0.5 bg-muted rounded-sm text-muted-foreground'>
            {typeLabel}
          </span>
          <p className='text-xs text-muted-foreground'>
            ファイル数: {zipEntryCount != null ? zipEntryCount : slot.files.length}
          </p>
          <p className='text-xs text-muted-foreground'>合計サイズ: {totalSize}</p>
        </div>
        <div className='flex items-center gap-1 shrink-0'>
          <button
            type='button'
            className='text-muted-foreground hover:text-foreground transition-colors p-0.5'
            onClick={(e) => {
              e.stopPropagation();
              onOpenModal();
            }}
            title='ファイル一覧を見る'
          >
            <List className='w-4 h-4' />
          </button>
          <button
            type='button'
            className='text-muted-foreground hover:text-destructive transition-colors p-0.5'
            onClick={(e) => {
              e.stopPropagation();
              onClearFiles(slot.id);
            }}
            title='ファイルをクリア'
          >
            <X className='w-4 h-4' />
          </button>
        </div>
      </div>

      {!hasArchive && (
        <label className='flex items-center justify-center gap-1.5 px-3 py-2 text-xs text-primary hover:bg-primary/5 cursor-pointer border-t border-border transition-colors'>
          <Upload className='w-3 h-3' />
          ファイルを追加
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
      )}
    </>
  );
}
