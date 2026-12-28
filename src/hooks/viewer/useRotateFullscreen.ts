/**
 * 責務: iOS 縦ロック時の CSS 擬似回転フルスクリーン状態を管理する。
 *       `transform: translateX(100vw) rotate(90deg)` でビューアーサーフェスを 90° CW 回転し、
 *       縦ロック端末で横画面いっぱいにコンテンツを表示する。
 *
 * 利用元: ContentsReadPage (ViewerBody) / VideoViewerBody
 * 依存: React useState / useEffect
 * 注意:
 *   - iOS は screen.orientation.lock() 不可・非 video 要素の requestFullscreen() 不可。
 *     CSS 回転が唯一の現実解。
 *   - surfaceStyle の transform と viewerRotation.ts の逆変換は必ず整合させること。
 *   - 回転は「ユーザーの意図（toggle）」として持ち、suspend はそれを覆い隠すだけ。
 *     suspend=true（キーボードを出すモーダルが開いている間）は回転を解除し、false に戻れば
 *     自動で横に復帰する（2026-09-14 まで復帰しない仕様だったが、モーダルを閉じるたびに
 *     回転し直す手間を無くした）。effect で state を書き戻さないので復帰の取りこぼしが無い。
 *   - 左右選択のポップメニューは回転サーフェスの中に出るので suspend に含めない
 *     （useViewerOrchestrator の suspendRotation を参照）。
 */
import { useState, useCallback } from 'react';
import type { CSSProperties } from 'react';
import type { ViewerRotation } from './viewerRotation';

interface UseRotateFullscreenParams {
  /** キーボードを出すモーダルが開いている間 true にすること */
  suspend: boolean;
}

interface UseRotateFullscreenResult {
  rotated: boolean;
  rotation: ViewerRotation;
  toggle: () => void;
  /** rotated 時のみサーフェス div に適用する style */
  surfaceStyle: CSSProperties | undefined;
}

// 90°CW 回転: 物理縦の safe-area を要素ローカル系に合わせてリマップする。
// 物理 top(ノッチ) → ローカル left / 物理 bottom(ホーム) → ローカル right
const ROTATED_STYLE = {
  width: 'var(--app-height)',
  height: '100vw',
  transformOrigin: 'top left',
  transform: 'translateX(100vw) rotate(90deg)',
  '--viewer-safe-top': 'env(safe-area-inset-right)',
  '--viewer-safe-right': 'env(safe-area-inset-bottom)',
  '--viewer-safe-bottom': 'env(safe-area-inset-left)',
  '--viewer-safe-left': 'env(safe-area-inset-top)'
} as CSSProperties;

export function useRotateFullscreen({
  suspend
}: UseRotateFullscreenParams): UseRotateFullscreenResult {
  const [intent, setIntent] = useState(false);
  const rotated = intent && !suspend;

  const toggle = useCallback(() => setIntent((v) => !v), []);

  const rotation: ViewerRotation = rotated ? 90 : 0;
  const surfaceStyle = rotated ? ROTATED_STYLE : undefined;

  return { rotated, rotation, toggle, surfaceStyle };
}
