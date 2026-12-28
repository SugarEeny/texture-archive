/**
 * 区間リピートの詳細調整モーダルの枠。PC は中央のダイアログ、SP は下シート（ViewerBookmarkSheet）。
 * ビューアーは戻る対応の既定が OFF なので closeOnBrowserBack を明示する（シート側は内部で明示済み）。
 * 中身は開くたびに作り直される（下書きは開いた時点の区間から始まる）。
 */
import { DialogTitle } from '@/components/ui/dialog';
import { useIsMobileLayout } from '@/hooks/useIsMobileLayout';
import { UnifiedModal } from '../../UnifiedModal';
import { ViewerBookmarkSheet } from '../list/ViewerBookmarkSheet';
import { LoopDetailBody, type LoopDetailBodyProps } from './LoopDetailBody';

const HEADING = '区間リピートの詳細調整';

interface Props extends LoopDetailBodyProps {
  open: boolean;
  onClose: () => void;
}

export function LoopDetailModal({ open, onClose, ...body }: Props) {
  const isMobile = useIsMobileLayout();
  if (isMobile) {
    return (
      <ViewerBookmarkSheet open={open} title={HEADING} onClose={onClose}>
        {({ requestClose, grabHandlers }) => (
          <LoopDetailBody {...body} onRequestClose={requestClose} grabHandlers={grabHandlers} />
        )}
      </ViewerBookmarkSheet>
    );
  }
  return (
    <UnifiedModal
      open={open}
      onOpenChange={(next) => !next && onClose()}
      closeOnBrowserBack
      className='max-h-[calc(var(--app-height)-2rem)] w-full max-w-[880px] overflow-y-auto p-5'
    >
      <DialogTitle className='sr-only'>{HEADING}</DialogTitle>
      <LoopDetailBody {...body} onRequestClose={onClose} />
    </UnifiedModal>
  );
}
