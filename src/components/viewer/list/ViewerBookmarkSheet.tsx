import type { ReactNode } from 'react';
import { DialogTitle } from '@/components/ui/dialog';
import { UnifiedModal } from '../../UnifiedModal';
import { useBottomSheetDrag, CLOSE_ANIM_MS } from '../../../hooks/useBottomSheetDrag';

export type SheetGrabHandlers = ReturnType<typeof useBottomSheetDrag>['grabHandlers'];

/** シートの中身へ渡すもの。requestClose = 下へ滑らせてから閉じる / grabHandlers = 掴む場所に付ける */
export interface BookmarkSheetControls {
  requestClose: () => void;
  grabHandlers: SheetGrabHandlers;
}

interface Props {
  open: boolean;
  /** スクリーンリーダー向けの見出し */
  title: string;
  /** 閉じ終わったとき（滑り終わり / 即時） */
  onClose: () => void;
  children: (controls: BookmarkSheetControls) => ReactNode;
}

/**
 * SP のブックマーク詳細シートの枠（画像・動画・音声で共用。中身は children が描く）。
 * ギャラリー（UnifiedModal・z-70）の上に重ねるので layer='stacked'。
 * 既存の BottomSheet は z-40 でギャラリーの下に潜るため使えない。ビューアーは
 * ModalBrowserBackDefaultContext で戻る対応を OFF にしているので、closeOnBrowserBack は明示 true。
 *
 * 出し入れ: Content は透明な fixed の枠にし、中の面（panel）を下から滑らせる（bottom-sheet-in）。
 * 下スワイプは BottomSheet / ViewerLayerSheet と同じ useBottomSheetDrag。×・背景・Esc・戻るも
 * requestClose を通して下へ滑らせてから閉じる。すぐ閉じたいときは呼び出し側が open を落とす
 */
export function ViewerBookmarkSheet({ open, title, onClose, children }: Props) {
  const { contentRef, dragY, dragging, requestClose, grabHandlers } = useBottomSheetDrag(
    open,
    onClose
  );
  return (
    <UnifiedModal
      open={open}
      onOpenChange={(next) => !next && requestClose()}
      layer='stacked'
      closeOnBrowserBack
      blurBackground={false}
      animation='none'
      className='fixed inset-x-0 bottom-0 rounded-none border-0 bg-transparent shadow-none'
    >
      <DialogTitle className='sr-only'>{title}</DialogTitle>
      <div
        ref={contentRef}
        data-testid='bookmark-sheet-panel'
        className='max-h-[85dvh] animate-[bottom-sheet-in_300ms_ease] overflow-y-auto rounded-t-xl border-t border-border bg-card px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-overlay'
        style={{
          transform: `translateY(${dragY}px)`,
          transition: dragging ? 'none' : `transform ${CLOSE_ANIM_MS}ms ease`
        }}
      >
        {children({ requestClose, grabHandlers })}
      </div>
    </UnifiedModal>
  );
}
