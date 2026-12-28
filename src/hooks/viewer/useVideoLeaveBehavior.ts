/**
 * 責務: 「viewer離脱時（PiP未使用時）」の挙動（端末ローカル）の読み書き。
 *       PiP を使っていない状態で viewer を離脱（close/back/Esc）した際に
 *       停止して閉じるか、自動で PiP に入るか、音声のみで続けるか（'audio'）を保持する。
 * 利用元: VideoSettingsPanel（設定変更）/ 離脱ガード側（離脱時の同期読み出し =
 *       loadLeaveBehavior。useVideoSessionLifetime が effect 実行時点の最新値を読む）
 * 依存: safeLocalStorage（例外安全な localStorage ラッパー）
 * 注意: 不正値は既定 ('stop') に戻す。PiP 使用中の離脱は常に再生継続（この設定は無関係）。
 */
import { useState } from 'react';
import { safeGetItem, safeSetItem } from '../../utils/safeLocalStorage';
import type { VideoViewerLeaveBehavior } from '../../types/video';

const LS_KEY = 'ta:video:leaveBehavior';
const DEFAULT_LEAVE_BEHAVIOR: VideoViewerLeaveBehavior = 'stop';
const VALID_VALUES: readonly VideoViewerLeaveBehavior[] = ['stop', 'pip', 'audio'];

export function loadLeaveBehavior(): VideoViewerLeaveBehavior {
  const s = safeGetItem(LS_KEY);
  return (VALID_VALUES as readonly string[]).includes(s ?? '')
    ? (s as VideoViewerLeaveBehavior)
    : DEFAULT_LEAVE_BEHAVIOR;
}

export function useVideoLeaveBehavior() {
  const [leaveBehavior, setLeaveBehaviorState] = useState<VideoViewerLeaveBehavior>(() =>
    loadLeaveBehavior()
  );
  const setLeaveBehavior = (v: VideoViewerLeaveBehavior) => {
    safeSetItem(LS_KEY, v);
    setLeaveBehaviorState(v);
  };
  return { leaveBehavior, setLeaveBehavior };
}
