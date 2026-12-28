// ビューアーサーフェスの CSS 擬似回転（useRotateFullscreen）を、内側のスライダー等が読むための文脈。
// 既定 0 = Provider 外（通常画面・浮遊ミニプレイヤー）は回転なし。
import { createContext, useContext } from 'react';
import type { ViewerRotation } from '../hooks/viewer/viewerRotation';

export const ViewerRotationContext = createContext<ViewerRotation>(0);

export function useViewerRotation(): ViewerRotation {
  return useContext(ViewerRotationContext);
}
