import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { useBottomSheetDrag, CLOSE_ANIM_MS } from '../hooks/useBottomSheetDrag';
import { useBrowserBackDismiss } from '../hooks/useBrowserBackDismiss';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: React.ReactNode;
  /** スクリーンリーダー向けの見出し。既定は「プレビュー」 */
  title?: string;
}

type GrabHandlers = ReturnType<typeof useBottomSheetDrag>['grabHandlers'];

/** 掴んで下スワイプで閉じられる上部バー（ハンドル＋✕ボタン） */
function SheetGrabBar({ handlers, onClose }: { handlers: GrabHandlers; onClose: () => void }) {
  return (
    <div
      className='relative flex items-center justify-center h-11 shrink-0 touch-none cursor-grab select-none'
      {...handlers}
    >
      <div className='w-12 h-1.5 rounded-full bg-muted-foreground/40' />
      <button
        type='button'
        aria-label='閉じる'
        onClick={onClose}
        onPointerDown={(e) => e.stopPropagation()}
        className='absolute right-2 top-1/2 -translate-y-1/2 grid place-items-center w-9 h-9 rounded-full text-muted-foreground hover:bg-accent active:bg-muted'
      >
        <X className='w-5 h-5' />
      </button>
    </div>
  );
}

export function BottomSheet({ open, onOpenChange, children, title = 'プレビュー' }: Props) {
  const { contentRef, dragY, dragging, closing, requestClose, grabHandlers } = useBottomSheetDrag(
    open,
    () => onOpenChange(false)
  );
  // ブラウザの戻る（iOS のスワイプ戻りを含む）で閉じる。上に重なった UnifiedModal があれば先にそちらが閉じる
  useBrowserBackDismiss(open, () => onOpenChange(false));
  const exitContent = closing ? '' : 'data-[state=closed]:animate-[bottom-sheet-out_300ms_ease]';
  const exitOverlay = closing ? '' : 'data-[state=closed]:animate-[overlay-out_200ms_ease]';

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay
          data-testid='bottom-sheet-overlay'
          className={`fixed inset-0 z-40 bg-black/40 data-[state=open]:animate-[overlay-in_200ms_ease] ${exitOverlay}`}
          style={{
            opacity: 1 - Math.min(dragY / window.innerHeight, 1),
            transition: dragging ? 'none' : 'opacity 260ms ease'
          }}
          onClick={requestClose}
        />
        <DialogPrimitive.Content
          ref={contentRef}
          aria-describedby={undefined}
          className={`fixed inset-x-0 bottom-0 z-50 flex flex-col rounded-t-2xl bg-background border-t border-x border-foreground/15 h-[92vh] focus:outline-none data-[state=open]:animate-[bottom-sheet-in_300ms_ease] ${exitContent}`}
          style={{
            transform: `translateY(${dragY}px)`,
            transition: dragging ? 'none' : `transform ${CLOSE_ANIM_MS}ms ease`
          }}
          onOpenAutoFocus={(e) => e.preventDefault()}
        >
          <DialogPrimitive.Title className='sr-only'>{title}</DialogPrimitive.Title>
          <SheetGrabBar handlers={grabHandlers} onClose={requestClose} />
          <div className='flex-1 min-h-0 flex flex-col overflow-hidden'>{children}</div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
