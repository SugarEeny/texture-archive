import { RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { ReactNode } from 'react';
import type { FileSlot } from '../../utils/fileUtils';

interface Props {
  selectedSlot: FileSlot;
  isSubmitting: boolean;
  disabled?: boolean;
  onCancel: () => void;
  onSubmit: () => void;
  onBackToMain: () => void;
  submitLabel?: string;
  /** 左側に出す要素。渡すと「本体の編集に戻る」の代わりに置く（記事タブ中の案内など） */
  leadingSlot?: ReactNode;
  /** 追加画面の「すべてクリア」。本体スロットで leadingSlot が無いときだけ左に出す（未指定なら出さない） */
  onClearAll?: () => void;
  clearAllDisabled?: boolean;
}

export function FormFooter({
  selectedSlot,
  isSubmitting,
  disabled = false,
  onCancel,
  onSubmit,
  onBackToMain,
  submitLabel = '作品を作成',
  leadingSlot,
  onClearAll,
  clearAllDisabled = false
}: Props) {
  const isVariant = selectedSlot.type === 'variant';
  return (
    <div className='sticky mt-4 bottom-0 shrink-0 border-t border-border rounded-b-xl px-6 py-3 flex justify-between bg-card @max-[700px]/shell:flex-col @max-[700px]/shell:gap-2 @max-[700px]/shell:rounded-none @max-[700px]/shell:px-4 @max-[700px]/shell:bg-background'>
      {leadingSlot ? (
        <div className='flex items-center'>{leadingSlot}</div>
      ) : isVariant ? (
        <div className='@max-[700px]/shell:w-full'>
          <Button
            type='button'
            variant='outline'
            className='@max-[700px]/shell:w-full @max-[700px]/shell:h-10'
            onClick={onBackToMain}
          >
            本体の編集に戻る
          </Button>
        </div>
      ) : onClearAll ? (
        <div className='@max-[700px]/shell:w-full'>
          <Button
            type='button'
            variant='ghost'
            className='text-muted-foreground @max-[700px]/shell:w-full @max-[700px]/shell:h-10'
            onClick={onClearAll}
            disabled={isSubmitting || clearAllDisabled}
          >
            <RotateCcw className='w-4 h-4' />
            すべてクリア
          </Button>
        </div>
      ) : (
        <div className='@max-[700px]/shell:hidden' />
      )}
      <div className='flex gap-3 @max-[700px]/shell:w-full @max-[700px]/shell:gap-2'>
        <Button
          type='button'
          variant='outline'
          className='text-foreground @max-[700px]/shell:flex-[1] @max-[700px]/shell:h-10'
          onClick={onCancel}
          disabled={isSubmitting}
        >
          キャンセル
        </Button>
        <Button
          type='button'
          className='@max-[700px]/shell:flex-[1.4] @max-[700px]/shell:h-10'
          onClick={onSubmit}
          disabled={isSubmitting || disabled}
        >
          {isSubmitting ? `${submitLabel === '更新する' ? '更新中' : '作成中'}...` : submitLabel}
        </Button>
      </div>
    </div>
  );
}
