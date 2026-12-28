/**
 * 責務: ローカル動画 File からオフセット位置のフレームを1枚キャプチャして {file, url} を返す。
 * 利用元: useAutoThumbnail（動画スロット自動サムネ設定）
 * 依存: captureVideoFrame (canvas draw+toBlob)
 * 注意: source objectURL は内部で生成し、完了/失敗を問わず必ず revoke する。
 *       返す url（キャプチャ結果）の所有権は呼び出し側。
 *       hookではないため StrictMode の二重 effect を考慮しなくてよい。
 *       失敗時（decode 不能 / toBlob null / タイムアウト）は null を返す（クラッシュしない）。
 */
import { captureVideoFrame } from './captureVideoFrame';

type Captured = { file: File; url: string };

/** error が発火しないまま読み込みが進まない環境でも、自動サムネの処理を必ず終わらせるための上限 */
const CAPTURE_TIMEOUT_MS = 15000;

export async function captureFrameFromFile(file: File, offsetMs: number): Promise<Captured | null> {
  const sourceUrl = URL.createObjectURL(file);
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const result = await new Promise<Captured | null>((resolve) => {
      let settled = false;
      const finish = (captured: Captured | null) => {
        // タイムアウト後に遅れて撮れたフレームは呼び出し側に届かないので、ここで解放する
        if (settled) {
          if (captured) URL.revokeObjectURL(captured.url);
          return;
        }
        settled = true;
        resolve(captured);
      };

      const videoEl = document.createElement('video');
      videoEl.muted = true;
      videoEl.preload = 'auto';

      const onSeeked = async () => {
        videoEl.removeEventListener('seeked', onSeeked);
        finish(await captureVideoFrame(videoEl));
      };

      videoEl.addEventListener('loadedmetadata', () => {
        const durationMs = Math.floor(videoEl.duration * 1000);
        const targetMs = Math.max(0, Math.min(offsetMs, Math.floor(durationMs / 2)));
        videoEl.currentTime = targetMs / 1000;
        videoEl.addEventListener('seeked', onSeeked);
      });
      // ブラウザが読めない形式（HEVC の mkv 等）は loadedmetadata が来ず error だけが来る
      videoEl.addEventListener('error', () => finish(null));
      timer = setTimeout(() => finish(null), CAPTURE_TIMEOUT_MS);

      videoEl.src = sourceUrl;
    });
    return result;
  } finally {
    clearTimeout(timer);
    URL.revokeObjectURL(sourceUrl);
  }
}
