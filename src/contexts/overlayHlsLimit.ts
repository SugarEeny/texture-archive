/**
 * 責務: 重ねて再生の動画の層のうち、HLS（サーバー変換）の同時数上限を超える層を決める純関数。
 * 注意: サーバーの変換上限は transcodeSession.ts の MAX_SESSIONS（2）。メインの HLS も数える。
 */

export const OVERLAY_MAX_HLS = 2;
export const OVERLAY_HLS_LIMIT_MESSAGE = '変換が必要な動画は同時に 2 本まで';

export type OverlayHlsDecision = 'pending' | 'allow' | 'block';

/**
 * 層ごとの判定。modes は descriptor が届いた層だけ値を持つ（未取得は undefined）。
 * 並び順で先の層を優先し、上限を超えた HLS の層を block にする。
 */
export function decideOverlayHls(
  layers: { id: string; kind: 'audio' | 'video' }[],
  modes: Record<string, 'direct' | 'hls' | null | undefined>,
  mainIsHls: boolean,
  max: number = OVERLAY_MAX_HLS
): Record<string, OverlayHlsDecision> {
  const result: Record<string, OverlayHlsDecision> = {};
  let used = mainIsHls ? 1 : 0;
  for (const l of layers) {
    if (l.kind !== 'video') continue;
    const mode = modes[l.id];
    if (mode === undefined || mode === null) {
      result[l.id] = 'pending';
    } else if (mode === 'hls') {
      if (used >= max) {
        result[l.id] = 'block';
      } else {
        used += 1;
        result[l.id] = 'allow';
      }
    } else {
      result[l.id] = 'allow';
    }
  }
  return result;
}
