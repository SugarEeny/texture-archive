import type { MediaControllerPersistence } from '../hooks/viewer/useVideoController';

/**
 * 重ねて再生の層用の persistence。層の音量は保存しない（メインの音量設定を汚さない）。
 * useVideoController の effect deps に入るため、モジュール定数として共有する。
 */
export const OVERLAY_PERSISTENCE: MediaControllerPersistence = {
  loadVolume: () => ({ volume: 1, muted: false }),
  saveVolume: () => {},
  loadRate: () => 1
};
