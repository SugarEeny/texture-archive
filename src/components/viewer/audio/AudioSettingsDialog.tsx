import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { UnifiedModal } from '../../UnifiedModal';
import { AudioSettingsPanel } from '../../settings/AudioSettingsPanel';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** 音声ビューアー内の設定モーダル。AudioSettingsPanel をそのまま描画する。 */
export function AudioSettingsDialog({ open, onOpenChange }: Props) {
  return (
    <UnifiedModal
      open={open}
      onOpenChange={onOpenChange}
      className='w-full max-w-4xl h-[85vh] flex flex-col overflow-hidden'
    >
      <div className='flex items-center px-4 py-3 border-b border-border shrink-0'>
        <DialogPrimitive.Title className='text-sm font-semibold flex-1'>
          オーディオ設定
        </DialogPrimitive.Title>
        <button
          type='button'
          onClick={() => onOpenChange(false)}
          title='閉じる'
          className='p-1 rounded-sm hover:bg-accent'
        >
          <X className='size-4' />
        </button>
      </div>
      <div className='flex-1 min-h-0 overflow-y-auto p-5 text-sm'>
        <AudioSettingsPanel />
      </div>
    </UnifiedModal>
  );
}
