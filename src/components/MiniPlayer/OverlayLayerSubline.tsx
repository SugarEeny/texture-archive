import { Tag } from '../common/Tag';
import { formatTime } from '../../utils/formatTime';
import { cn } from '../../lib/utils';
import { overlayMutedText } from './overlaySurface';
import type { OverlaySurface } from './overlaySurface';
import type { OverlayLayerView } from './useOverlayLayerView';

interface Props {
  view: OverlayLayerView;
  surface: OverlaySurface;
  /** 詰めた行: 低いタグ + 経過時間だけ */
  compact?: boolean;
}

/** 題名の下の 1 行: 種別タグ + 状態（エラー / 準備中 / 経過 と全長） */
export function OverlayLayerSubline({ view, surface, compact = false }: Props) {
  const { errorMessage, isLoading, position, total, kindLabel } = view;
  return (
    <div className={cn('flex items-center gap-2 text-xs', overlayMutedText(surface))}>
      <Tag className={compact ? 'h-4' : undefined}>{kindLabel}</Tag>
      {errorMessage ? (
        <span role='alert' className='truncate text-destructive'>
          {errorMessage}
        </span>
      ) : isLoading ? (
        <span>準備中</span>
      ) : (
        <span className='tabular-nums'>
          {compact ? formatTime(position) : `${formatTime(position)} / ${formatTime(total)}`}
        </span>
      )}
    </div>
  );
}
