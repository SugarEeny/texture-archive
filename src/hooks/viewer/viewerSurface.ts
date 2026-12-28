import type { ViewerSurface } from '../../types/viewer';

/** PC/SP 判定の閾値 (AppLayout / useTouchSurface / pageQualityAuto と共通) */
export const VIEWER_SURFACE_BREAKPOINT = 1024;

/**
 * ビューポート幅から viewer surface ('pc' | 'sp') を解決する純粋関数。
 * テスト容易性のため hook から分離している（pageQualityAuto 準拠）。
 */
export function resolveViewerSurface(viewportWidth: number): ViewerSurface {
  return viewportWidth < VIEWER_SURFACE_BREAKPOINT ? 'sp' : 'pc';
}
