import type { ViewerZoomMode } from '../../types/viewer';

export function cycleZoomMode(mode: ViewerZoomMode): ViewerZoomMode {
  if (mode === 'fit') return 'fit-width';
  if (mode === 'fit-width') return 'dot';
  return 'fit';
}
