/**
 * 責務: マウント時のビューポート幅から viewer surface ('pc' | 'sp') を1回だけ解決して返す
 * 利用元: useViewerSettings（ビューア読取り経路）
 * 依存: viewerSurface.ts (resolveViewerSurface)
 * 注意:
 *   - surface はマウント時に一度だけ解決される（リサイズで再解決しない）。
 *     セッション中に 1024px を跨いでリサイズしてもビューアを再マウントするまで切り替わらない。
 *     これは usePageQualityMode の画質解決と同じ意図的な挙動。
 *   - 設定画面の PC/SP 切替は手動トグルなのでこのフックは使わない。
 */
import { useState } from 'react';
import { resolveViewerSurface } from './viewerSurface';
import type { ViewerSurface } from '../../types/viewer';

export function useViewerSurface(): ViewerSurface {
  const [surface] = useState<ViewerSurface>(() => resolveViewerSurface(window.innerWidth));
  return surface;
}
