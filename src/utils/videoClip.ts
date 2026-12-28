/**
 * A-B 区間リピート用の区間クリップ（A-B ちょうど・0 始まり・B フレーム無しの断片 MP4）に関する
 * フロント側の純粋関数群。窓の決め方（コマ境界への丸め）はサーバー専権
 * （server/helpers/video/clipWindow.ts）でここには持たない。フロントが持つのは
 * 「サーバーが返したクリップが今の A/B と同じ区間か」の判定と、「そもそもクリップ化を
 * 試す価値があるか」の粗い事前判定だけ。
 */
import type { VideoPlaybackDescriptor } from '../types/video';

/** fps が分からないときの判定に使うコマ数（秒あたり） */
const FALLBACK_FPS = 30;
/** サーバーのミリ秒丸め（コマ境界 → 整数 ms）で出る誤差の逃げ（ms） */
const ROUND_SLACK_MS = 1;

/**
 * クリップが [aMs, bMs] と同じ区間か。サーバーは A を下・B を上へコマ境界に合わせるので、
 * 開始・終了とも 1 コマ以内のずれなら一致とみなす（fps 不明・0 以下は 1/30 秒相当）。
 */
export function segmentMatchesRange(
  clip: { startMs: number; endMs: number },
  aMs: number,
  bMs: number,
  fps: number | null
): boolean {
  const tolMs = 1000 / (fps && fps > 0 ? fps : FALLBACK_FPS) + ROUND_SLACK_MS;
  return Math.abs(clip.startMs - aMs) <= tolMs && Math.abs(clip.endMs - bMs) <= tolMs;
}

/** ループ区間の長さの下限（ms）。useLoopRange の MIN_LOOP_SEC(0.2s)未満はほぼ誤操作 */
export const CLIP_ELIGIBLE_MIN_SPAN_MS = 500;

/**
 * ループ区間の長さの上限（ms）。サーバーの CLIP_MAX_SEC(60秒)と同じ値
 * （server/helpers/video/clipWindow.ts。余白は付けないので差し引きは無い）。
 * 境界のコマ丸め差はサーバーの unsupported 応答に委ねる。ここは無駄打ちを減らす粗いガード。
 */
export const CLIP_ELIGIBLE_MAX_SPAN_MS = 60_000;

export interface ClipEligibilityInput {
  /** descriptor.mode。descriptor 未取得時は null */
  mode: VideoPlaybackDescriptor['mode'] | null;
  aMs: number;
  bMs: number;
}

/**
 * クリップ化を試す価値があるか。direct（原画質 MP4 直配信）以外は常に不適格
 * （hls はそもそも精密シークの遅さが問題にならない。多音声で hls に落ちた場合も
 * これで自動的に対象外になる）。
 */
export function isClipEligible(o: ClipEligibilityInput): boolean {
  if (o.mode !== 'direct') return false;
  const span = o.bMs - o.aMs;
  return span >= CLIP_ELIGIBLE_MIN_SPAN_MS && span <= CLIP_ELIGIBLE_MAX_SPAN_MS;
}
