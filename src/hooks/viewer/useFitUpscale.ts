/**
 * 責務: 全体表示で原寸より大きく引き伸ばすかを1つに決める。優先順位は 一時上書き > 保存済みの既定値。
 * 利用元: useViewerOrchestrator（→ ViewerBody / ViewerSettingsDialog）
 * 依存: useViewerImageCommon
 * 注意:
 *   - **一時上書きは保存しない**（この作品を開いている間だけ）。UI 側で必ず注記を出すこと。
 *   - **上書きの破棄は effect ではなく派生で行う**。上書きに contentId を持たせて
 *     「今見ている作品のものだけ有効」と解釈する。effect で消すと作品切替直後の
 *     1フレームに前の作品の上書きが残る（useImageInterpolation と同じ判断）。
 */
import { useState } from 'react';
import { useViewerImageCommon } from './useViewerImageCommon';

export interface FitUpscaleState {
  /** 実際に適用する値（一時上書き > 保存済みの既定値）*/
  enabled: boolean;
  /** この作品を開いている間だけ有効な上書き。保存はしない */
  setEnabled: (enabled: boolean) => void;
}

export function useFitUpscale({ contentId }: { contentId: number }): FitUpscaleState {
  const imageCommon = useViewerImageCommon();
  const [override, setOverride] = useState<{ contentId: number; enabled: boolean } | null>(null);

  // 作品が変わったら上書きは無効。state を消さず派生で判定するので、切替直後の1フレームにも残らない
  const activeOverride = override && override.contentId === contentId ? override.enabled : null;
  const enabled = activeOverride ?? imageCommon.fitUpscale;

  const setEnabled = (next: boolean) => setOverride({ contentId, enabled: next });

  return { enabled, setEnabled };
}
