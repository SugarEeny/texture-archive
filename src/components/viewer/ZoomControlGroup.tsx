import { Plus, Minus, Expand, MoveHorizontal, LayoutGrid, ZoomIn } from 'lucide-react';
import { Button } from '../ui/button';
import { cn } from '@/lib/utils';
import { ZOOM_MODE_LABELS } from './viewerZoomLabels';
import {
  FLOATING_HOVER,
  FLOATING_ICON,
  FLOATING_INSET,
  FLOATING_TEXT_MUTED,
  FLOATING_TEXT_STRONG
} from './floatingMenuStyles';
import { ViewerSelectMenu } from './ViewerSelectMenu';
import type { ViewerZoomMode } from '../../types/viewer';

const ZOOM_MODE_ICONS: Record<ViewerZoomMode, React.ComponentType<{ className?: string }>> = {
  fit: Expand,
  'fit-width': MoveHorizontal,
  dot: LayoutGrid,
  custom: ZoomIn
};

const SELECT_MODES: ViewerZoomMode[] = ['fit', 'fit-width', 'dot'];

const ITEM = `w-full text-left flex items-center gap-2 text-sm rounded-sm px-2 py-1.5 ${FLOATING_HOVER}`;

interface Props {
  zoomMode: ViewerZoomMode;
  effectiveScalePercent: number;
  canZoomIn: boolean;
  canZoomOut: boolean;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onSetZoomMode: (m: ViewerZoomMode) => void;
}

export function ZoomControlGroup({
  zoomMode,
  effectiveScalePercent,
  canZoomIn,
  canZoomOut,
  onZoomIn,
  onZoomOut,
  onSetZoomMode
}: Props) {
  return (
    <div className={`flex items-center gap-0.5 rounded-xl ${FLOATING_INSET} px-2 py-1`}>
      <Button
        variant='ghost'
        size='icon'
        onClick={onZoomOut}
        title='縮小'
        disabled={!canZoomOut}
        className={`h-8 w-8 ${FLOATING_ICON} disabled:opacity-40 disabled:cursor-not-allowed`}
      >
        <Minus className='size-4' />
      </Button>
      <ViewerSelectMenu
        trigger={
          <button
            type='button'
            title='ズームモードを選択'
            className={`w-12 text-center text-xs tabular-nums ${FLOATING_ICON} px-1 py-1 transition-colors rounded-sm`}
          >
            {Math.round(effectiveScalePercent)}%
          </button>
        }
      >
        {SELECT_MODES.map((mode) => {
          const Icon = ZOOM_MODE_ICONS[mode];
          const isActive = zoomMode === mode;
          return (
            <button
              key={mode}
              type='button'
              className={cn(
                ITEM,
                isActive
                  ? `bg-primary/15 dark:bg-primary/20 ${FLOATING_TEXT_STRONG}`
                  : FLOATING_TEXT_MUTED
              )}
              onClick={() => onSetZoomMode(mode)}
            >
              <Icon className='size-4' />
              {ZOOM_MODE_LABELS[mode]}
            </button>
          );
        })}
      </ViewerSelectMenu>
      <Button
        variant='ghost'
        size='icon'
        onClick={onZoomIn}
        title='拡大'
        disabled={!canZoomIn}
        className={`h-8 w-8 ${FLOATING_ICON} disabled:opacity-40 disabled:cursor-not-allowed`}
      >
        <Plus className='size-4' />
      </Button>
    </div>
  );
}
