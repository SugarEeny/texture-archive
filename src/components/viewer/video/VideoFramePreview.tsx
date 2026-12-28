import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';

interface Props {
  videoRef: RefObject<HTMLVideoElement | null>;
}

/** モーダルを開いた時点の動画フレームを canvas に静止画として描画する。
 *  同一オリジンの src なので tainted canvas の心配は不要。 */
export function VideoFramePreview({ videoRef }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;

    const w = video.videoWidth || 640;
    const h = video.videoHeight || 360;
    canvas.width = w;
    canvas.height = h;
    canvas.getContext('2d')?.drawImage(video, 0, 0, w, h);
    // モーダルが開いた瞬間に1回だけ描画すれば十分
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className='w-full h-full object-contain bg-muted'
      aria-label='現在のフレームプレビュー'
    />
  );
}
