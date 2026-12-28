/** 代表フレームを取る位置の下端（尺に対する割合）。先頭の黒画面・ロゴを避ける */
const FIRST_RATIO = 0.05;
/** 上端。末尾のエンドカードを避ける */
const LAST_RATIO = 0.95;

/**
 * 動画から代表フレームを抜く位置（ミリ秒）を、尺に対する相対位置で決める。
 *
 * 画像と違って**位置で選んでよい**。同じ動画の別画質版はタイムラインが一致するため、
 * 相対位置で取れば同じ場面が取れる（実測: 1/10 サイズに再エンコードしても
 * 16 点中 10 点が距離 3 以内）。
 *
 * ⚠️ 尺を超える位置に ffmpeg の -ss を当てると **exit code 0 のまま 0 バイト**が
 * 返る。静かに失敗して原因が分かりにくいので、位置の側で必ず尺の内側に抑える。
 *
 * 短い動画では位置が重複するので、その場合は間引いて点数を減らす。
 */
export function framePositions(durationMs: number, count: number): number[] {
  if (durationMs <= 0 || count <= 0) return [];
  if (count === 1) return [Math.min(Math.round(durationMs / 2), durationMs - 1)];

  const step = (LAST_RATIO - FIRST_RATIO) / (count - 1);
  const seen = new Set<number>();
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    const ms = Math.round(durationMs * (FIRST_RATIO + i * step));
    const clamped = Math.max(0, Math.min(ms, durationMs - 1));
    if (seen.has(clamped)) continue;
    seen.add(clamped);
    out.push(clamped);
  }
  return out;
}
