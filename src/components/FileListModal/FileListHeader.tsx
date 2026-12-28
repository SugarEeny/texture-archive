import { ChevronLeft, X } from 'lucide-react';
import { DialogTitle } from '@/components/ui/dialog';
import { cn } from '../../lib/utils';
import type { PickerPane } from './pickerState';

interface Props {
  /** 一覧の件数（今見ている階層） */
  count: number;
  pane: PickerPane;
  /** SP のプレビュー面で見出しに出す名前 */
  previewName?: string;
  onBack: () => void;
  onClose: () => void;
}

/**
 * モーダルのヘッダー。PC は常に「ファイル一覧 + 件数 + ×」。
 * SP のプレビュー面だけ「‹ / ファイル名 / ×」になる（DialogTitle は常に 1 つ DOM に残し、見えないだけにする）。
 */
export function FileListHeader({ count, pane, previewName, onBack, onClose }: Props) {
  const inPreview = pane === 'preview';
  return (
    <div
      className={cn(
        'flex h-[52px] shrink-0 items-center gap-3 border-b border-border px-4',
        inPreview && 'max-sm:pl-2'
      )}
    >
      {inPreview && (
        <button
          type='button'
          aria-label='一覧へ戻る'
          onClick={onBack}
          className='grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-accent sm:hidden'
        >
          <ChevronLeft className='size-4' />
        </button>
      )}
      {inPreview && previewName && (
        <span
          className='min-w-0 grow truncate text-base font-semibold sm:hidden'
          title={previewName}
        >
          {previewName}
        </span>
      )}
      <DialogTitle className={cn('grow text-base font-semibold', inPreview && 'max-sm:sr-only')}>
        ファイル一覧
      </DialogTitle>
      <span
        className={cn('text-xs font-medium text-muted-foreground', inPreview && 'max-sm:hidden')}
      >
        {count} ファイル
      </span>
      <button
        type='button'
        aria-label='閉じる'
        onClick={onClose}
        className='grid size-8 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-accent'
      >
        <X className='size-4' />
      </button>
    </div>
  );
}
