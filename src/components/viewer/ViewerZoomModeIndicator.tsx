import { Expand, MoveHorizontal, LayoutGrid, ZoomIn } from 'lucide-react';
import type { ViewerZoomMode } from '../../types/viewer';
import { ZOOM_MODE_LABELS } from './viewerZoomLabels';

const ZOOM_MODE_ICONS: Record<ViewerZoomMode, React.ComponentType<{ className?: string }>> = {
  fit: Expand,
  'fit-width': MoveHorizontal,
  dot: LayoutGrid,
  custom: ZoomIn
};

interface Props {
  mode: ViewerZoomMode;
  visible: boolean;
}

export function ViewerZoomModeIndicator({ mode, visible }: Props) {
  if (!visible) return null;
  const Icon = ZOOM_MODE_ICONS[mode];
  return (
    <div className='absolute inset-0 flex items-center justify-center pointer-events-none z-40'>
      <div className='rounded-xl bg-on-art-scrim px-6 py-4 text-on-art-fg flex flex-col items-center gap-2'>
        <Icon className='size-8' />
        <span className='text-sm'>{ZOOM_MODE_LABELS[mode]}</span>
      </div>
    </div>
  );
}
