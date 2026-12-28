/**
 * 責務: リスト行の枠。タッチ端末（`(hover: none)`）では左スワイプで右端に操作ボタン列（アイコンのみ）を出し、
 *       PC では素の div として children を描くだけ（DOM を変えない）。
 * 利用元: 作品追加 / 編集画面のファイル行
 * 依存: useHoverNone / useRowSwipe / ViewerRotationContext / SwipeActionRow/SwipeActionStrip
 * 注意:
 *   - PC・actions が空の時は data-swipe-row / touch-pan-y / ボタン列を出さない。
 *   - fullSwipeKey を渡した時だけ引ききりが有効（その key の action を実行）。
 *   - ビューアーの CSS 擬似回転（90°）の中では、見た目の左スワイプで開くよう回転を useRowSwipe へ渡す。
 *     回転中は touch-action を auto にする。iOS Safari では pan-y / pan-x のどちらでも回転した一覧の
 *     スクロールが止まった（実機で確認）。横スワイプと確定した後は useRowSwipe が touchmove を止める。
 *   - actions は毎レンダー新しい配列だと memo が効かない（呼び出し側で useMemo する）。
 *   - ボタン列は行の flex の末尾に付く。行の右 padding の外へ寄せたい時は stripClassName で調整する。
 */
import { memo, useId, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { useHoverNone } from '../../hooks/useHoverNone';
import { useRowSwipe } from '../../hooks/useRowSwipe';
import { useViewerRotation } from '../../contexts/ViewerRotationContext';
import { SwipeActionStrip, type SwipeAction } from './SwipeActionRow/SwipeActionStrip';

export type { SwipeAction };

interface SwipeActionRowProps {
  actions: SwipeAction[];
  /** この key の action を引ききりで実行する。指定時だけ引ききり有効 */
  fullSwipeKey?: string;
  className?: string;
  stripClassName?: string;
  onClick?: () => void;
  onDoubleClick?: () => void;
  'data-testid'?: string;
  children: ReactNode;
}

function SwipeActionRowImpl({
  actions,
  fullSwipeKey,
  className,
  stripClassName,
  onClick,
  onDoubleClick,
  'data-testid': testId,
  children
}: SwipeActionRowProps) {
  const id = useId();
  const hoverNone = useHoverNone();
  const rotation = useViewerRotation();
  const fullAction = fullSwipeKey ? actions.find((a) => a.key === fullSwipeKey) : undefined;
  const { rowRef, stripRef, isOpen, close, onClickCapture } = useRowSwipe({
    id,
    enabled: hoverNone,
    actionCount: actions.length,
    fullSwipe: fullAction ? fullAction.onSelect : undefined,
    rotation
  });

  if (!hoverNone || actions.length === 0) {
    return (
      <div
        className={className}
        onClick={onClick}
        onDoubleClick={onDoubleClick}
        data-testid={testId}
      >
        {children}
      </div>
    );
  }
  return (
    <div
      ref={rowRef}
      data-swipe-row=''
      data-testid={testId}
      className={cn('relative', rotation === 90 ? 'touch-auto' : 'touch-pan-y', className)}
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      onClickCapture={onClickCapture}
    >
      {children}
      <SwipeActionStrip
        actions={actions}
        isOpen={isOpen}
        onDone={close}
        stripRef={stripRef}
        className={stripClassName}
      />
    </div>
  );
}

export const SwipeActionRow = memo(SwipeActionRowImpl);
