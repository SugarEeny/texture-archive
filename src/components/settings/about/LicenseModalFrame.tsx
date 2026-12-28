import type { ReactNode } from 'react';
import { ChevronLeft, X } from 'lucide-react';
import { DialogTitle } from '@/components/ui/dialog';
import { UnifiedModal } from '@/components/UnifiedModal';
import { cn } from '@/lib/utils';

/**
 * PC は 960x656 の固定（読み込みや選択で大きさを動かさない）。スマホは上を 16px 空けた下シート。
 * SP は UnifiedModal の外枠の余白から fixed で抜け出す（FileListModalContent と同じ形）
 */
const FRAME_CLASS = [
  'flex w-full flex-col overflow-hidden p-0',
  'md:h-[656px] md:max-h-full md:max-w-[960px]',
  'max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:max-w-none',
  'max-md:h-[calc(var(--app-height)-1rem-env(safe-area-inset-top))]',
  'max-md:rounded-b-none max-md:border-x-0 max-md:border-b-0',
  'max-md:pb-[env(safe-area-inset-bottom)]'
].join(' ');

interface Props {
  title: string;
  open: boolean;
  onClose: () => void;
  /** 渡すと、見出しの代わりに「‹ 一覧」を出す（スマホで全文を見ている間） */
  onBack?: () => void;
  children: ReactNode;
}

export function LicenseModalFrame({ title, open, onClose, onBack, children }: Props) {
  return (
    <UnifiedModal open={open} onOpenChange={(next) => !next && onClose()} className={FRAME_CLASS}>
      <div className='flex h-[52px] shrink-0 items-center justify-between border-b border-border pr-2 pl-4'>
        {onBack && (
          <button
            type='button'
            onClick={onBack}
            className='-ml-2 flex h-9 items-center gap-1 rounded-lg px-2 text-sm text-muted-foreground hover:bg-accent'
          >
            <ChevronLeft className='size-4' aria-hidden />
            一覧
          </button>
        )}
        <DialogTitle className={cn('text-base font-semibold', onBack && 'sr-only')}>
          {title}
        </DialogTitle>
        <button
          type='button'
          aria-label='閉じる'
          onClick={onClose}
          className='grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-accent'
        >
          <X className='size-4' />
        </button>
      </div>
      {children}
    </UnifiedModal>
  );
}
