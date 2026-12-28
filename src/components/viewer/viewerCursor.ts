// ViewerCanvas のカーソル解決ロジック（react-refresh 対応でコンポーネントと分離）
import {
  CHEVRON_LEFT_CURSOR,
  CHEVRON_RIGHT_CURSOR,
  CHEVRON_UP_CURSOR,
  CHEVRON_DOWN_CURSOR
} from '../../hooks/viewer/viewerCursors';
import type { TapZone, TapZoneVertical } from '../../hooks/viewer/viewerTapZone';
import type { ViewerZoomMode } from '../../types/viewer';

export function viewerCursor(opts: {
  zoomSource: 'none' | 'longpress' | 'wheel';
  isDragging: boolean;
  zoomLevel: number;
  hoverZone: TapZone | TapZoneVertical | null;
  isIdle: boolean;
  zoomMode?: ViewerZoomMode;
}): string {
  if (opts.isIdle) return 'none';
  if (opts.zoomMode !== undefined && opts.zoomMode !== 'fit') {
    if (opts.isDragging) return 'grabbing';
    if (opts.hoverZone === 'left') return CHEVRON_LEFT_CURSOR;
    if (opts.hoverZone === 'right') return CHEVRON_RIGHT_CURSOR;
    if (opts.hoverZone === 'top') return CHEVRON_UP_CURSOR;
    if (opts.hoverZone === 'bottom') return CHEVRON_DOWN_CURSOR;
    return 'grab';
  }
  if (opts.zoomSource === 'longpress') return 'grabbing';
  if (opts.zoomSource === 'wheel' || opts.zoomLevel > 1) {
    return opts.isDragging ? 'grabbing' : 'grab';
  }
  if (opts.hoverZone === 'left') return CHEVRON_LEFT_CURSOR;
  if (opts.hoverZone === 'right') return CHEVRON_RIGHT_CURSOR;
  if (opts.hoverZone === 'top') return CHEVRON_UP_CURSOR;
  if (opts.hoverZone === 'bottom') return CHEVRON_DOWN_CURSOR;
  return 'default';
}
