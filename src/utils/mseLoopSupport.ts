/**
 * 区間ループを MSE（継ぎ目なし）で行うか、従来のシーク方式（保険）で行うかの判定。
 * 環境の読み取りは小さな関数に分け、判定そのものは値だけを受け取る純粋関数にしてある。
 */

export type LoopStrategy = 'mse' | 'seek';

export type LoopStrategyReason =
  | 'ok'
  | 'not-direct'
  | 'duration-out-of-range'
  | 'no-mse'
  | 'type-unsupported'
  | 'airplay'
  | 'abandoned'
  | 'hidden';

export type LoopStrategyInput = {
  /** descriptor.mode */
  mode: 'direct' | 'hls';
  /** 区間の長さ（B - A、秒） */
  durationSec: number;
  /** ManagedMediaSource ?? MediaSource があるか */
  hasMse: boolean;
  /** isTypeSupported(mime) の結果 */
  typeSupported: boolean;
  airPlay: boolean;
  /** この区間が（MSE を）諦めた記録に載っているか */
  abandoned: boolean;
  /** 前面にあるか */
  visible: boolean;
};

export const MIN_MSE_LOOP_SEC = 0.5;
export const MAX_MSE_LOOP_SEC = 60;

export function decideLoopStrategy(i: LoopStrategyInput): {
  strategy: LoopStrategy;
  reason: LoopStrategyReason;
} {
  const seek = (reason: LoopStrategyReason) => ({ strategy: 'seek' as const, reason });
  if (i.mode !== 'direct') return seek('not-direct');
  if (!(i.durationSec >= MIN_MSE_LOOP_SEC && i.durationSec <= MAX_MSE_LOOP_SEC)) {
    return seek('duration-out-of-range');
  }
  if (!i.hasMse) return seek('no-mse');
  if (!i.typeSupported) return seek('type-unsupported');
  if (i.airPlay) return seek('airplay');
  if (i.abandoned) return seek('abandoned');
  if (!i.visible) return seek('hidden');
  return { strategy: 'mse', reason: 'ok' };
}

/** ManagedMediaSource（iOS）を優先し、無ければ MediaSource */
export function getMseConstructor<T>(g: {
  ManagedMediaSource?: T;
  MediaSource?: T;
}): T | undefined {
  return g.ManagedMediaSource ?? g.MediaSource;
}

/** AirPlay（リモート再生）中か。MSE の映像は AirPlay へ渡せない */
export function isAirPlayActive(video: {
  remote?: { state?: string };
  webkitCurrentPlaybackTargetIsWireless?: boolean;
}): boolean {
  return (
    video.remote?.state === 'connected' || video.webkitCurrentPlaybackTargetIsWireless === true
  );
}

export function isDocumentVisible(doc: { visibilityState?: string }): boolean {
  return doc.visibilityState === 'visible';
}
