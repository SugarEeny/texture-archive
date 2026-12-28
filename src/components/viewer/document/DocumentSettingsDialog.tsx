import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { UnifiedModal } from '../../UnifiedModal';
import type { DocumentViewerSettings } from '../../../utils/document/viewerSettings';
import { DocumentSettingsFields } from './DocumentSettingsFields';

interface DocumentSettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  settings: DocumentViewerSettings;
  onChange: (patch: Partial<DocumentViewerSettings>) => void;
  /** 現在の本文領域が見開きに耐えるか（見開きラジオの disable 判定） */
  canSpread?: boolean;
  /** ページめくりアニメーション（端末ごと localStorage。サーバー設定とは別系統） */
  pageAnimation?: boolean;
  onPageAnimationChange?: (v: boolean) => void;
}

/** 文章ビューアーの表示設定モーダル。patch 単位で onChange へ委譲する。 */
export function DocumentSettingsDialog({
  open,
  onOpenChange,
  settings,
  onChange,
  canSpread,
  pageAnimation,
  onPageAnimationChange
}: DocumentSettingsDialogProps) {
  return (
    <UnifiedModal
      open={open}
      onOpenChange={onOpenChange}
      className='w-full max-w-4xl h-[85vh] flex flex-col overflow-hidden'
    >
      <div className='flex items-center px-4 py-3 border-b border-border shrink-0'>
        <DialogPrimitive.Title className='text-sm font-semibold flex-1'>
          表示設定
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
        <DocumentSettingsFields
          settings={settings}
          onChange={onChange}
          canSpread={canSpread}
          pageAnimation={pageAnimation}
          onPageAnimationChange={onPageAnimationChange}
        />
      </div>
    </UnifiedModal>
  );
}
