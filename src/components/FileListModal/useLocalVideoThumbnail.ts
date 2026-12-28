/**
 * 責務: ローカル動画 File から一覧表示用サムネ URL を生成する。
 * 利用元: FileListRowThumb（ファイル一覧の手元の動画の行サムネ）
 * 依存: captureVideoFrame (canvas draw+toBlob)
 * 注意: source URL と生成サムネ URL を同一 effect 内で生成・revoke することで
 *       StrictMode の二重 effect に対応する（useMemo + 別 cleanup では revoke 済み URL を
 *       参照してしまう。5ecb457 の教訓）。
 *       アンマウント後の非同期キャプチャ結果は cancelled フラグで破棄する。
 */
import { useState, useEffect } from 'react';
import { captureVideoFrame } from '../../utils/captureVideoFrame';
import { clampThumbnailFrameMs } from '../../utils/clampThumbnailFrameMs';

export function useLocalVideoThumbnail(file: File, offsetMs: number): { thumbUrl: string | null } {
  const [thumbUrl, setThumbUrl] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    let generatedUrl: string | null = null;

    const sourceUrl = URL.createObjectURL(file);
    const videoEl = document.createElement('video');
    videoEl.muted = true;
    videoEl.preload = 'auto';

    const onSeeked = async () => {
      if (cancelled) return;
      videoEl.removeEventListener('seeked', onSeeked);
      const result = await captureVideoFrame(videoEl);
      if (cancelled || !result) return;
      generatedUrl = result.url;
      setThumbUrl(result.url);
    };

    const onLoadedMetadata = () => {
      if (cancelled) return;
      // 短尺クリップで抽出失敗しないよう duration/2 にクランプ
      const targetMs = clampThumbnailFrameMs(offsetMs, videoEl.duration * 1000);
      videoEl.currentTime = targetMs / 1000;
      videoEl.addEventListener('seeked', onSeeked);
    };

    videoEl.addEventListener('loadedmetadata', onLoadedMetadata);
    videoEl.src = sourceUrl;

    return () => {
      cancelled = true;
      videoEl.removeEventListener('loadedmetadata', onLoadedMetadata);
      videoEl.removeEventListener('seeked', onSeeked);
      URL.revokeObjectURL(sourceUrl);
      if (generatedUrl) URL.revokeObjectURL(generatedUrl);
      setThumbUrl(null);
    };
  }, [file, offsetMs]);

  return { thumbUrl };
}
