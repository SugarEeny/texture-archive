/**
 * 区間の詳細調整モーダルの拡大波形。ルーラー（2 段）+ 高さ約 120px の canvas。
 * 全体の levels が粗いときだけ、窓の細かい peaks（useWaveformWindow）に切り替えて描く。
 */
import { useEffect } from 'react';
import { useWaveformGestures } from '@/hooks/viewer/useWaveformGestures';
import { useCanvasSize } from '@/hooks/useCanvasSize';
import { useWaveformColors } from '@/hooks/viewer/useWaveformColors';
import { useWaveformWindow } from '@/hooks/viewer/useWaveformWindow';
import type { WaveformPeaks } from '@/types/waveform';
import { drawWaveform } from '@/utils/waveformDraw';
import { columnsFor, pickLevel } from '@/utils/waveformPeaks';
import { timeToX, type WaveformView } from '@/utils/waveformView';
import type { LoopDraft } from '@/utils/loopDraft';
import { WaveformEdgeHandle } from './WaveformEdgeHandle';
import { WaveformRuler } from './WaveformRuler';

interface Props {
  contentId: number;
  fileIndex?: number;
  audioIndex?: number;
  levels: WaveformPeaks[];
  view: WaveformView;
  /** 区間 [a, b]（秒）。未確定なら null */
  range: { a: number; b: number } | null;
  duration: number;
  /** 動画のコマ頭吸着用。音声は未指定 */
  fps?: number;
  /** A/B ハンドルのドラッグ。未指定ならハンドルを出さない */
  onRangeChange?: (d: LoopDraft) => void;
  /** 画面外の端のチップを押したときの中央寄せ（viewport の centerOn） */
  onCenterOn?: (t: number) => void;
  /** useWaveformViewport の update。ホイール・ドラッグ・ピンチの配線先 */
  update: (fn: (v: WaveformView) => WaveformView) => void;
}

export function WaveformDetail({
  contentId,
  fileIndex,
  audioIndex,
  levels,
  view,
  range,
  duration,
  fps,
  onRangeChange,
  onCenterOn,
  update
}: Props) {
  const { ref, size } = useCanvasSize<HTMLCanvasElement>();
  const colors = useWaveformColors();
  const windowPeaks = useWaveformWindow({
    contentId,
    fileIndex,
    audioIndex,
    levels,
    view,
    widthPx: size.width
  });

  useWaveformGestures(ref, { duration, update });

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas || size.width === 0 || levels.length === 0) return;
    canvas.width = size.width * size.dpr;
    canvas.height = size.height * size.dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const peaks = windowPeaks ?? pickLevel(levels, view.spanSec / size.width).peaks;
    drawWaveform(ctx, {
      width: size.width,
      height: size.height,
      dpr: size.dpr,
      columns: columnsFor(peaks, view, size.width),
      colors,
      rangeX: range
        ? { x0: timeToX(range.a, view, size.width), x1: timeToX(range.b, view, size.width) }
        : null,
      markerXs: range ? [timeToX(range.a, view, size.width)] : undefined
    });
  }, [ref, size, levels, windowPeaks, view, range, colors]);

  const handles = range && onRangeChange ? (['a', 'b'] as const) : [];
  return (
    <div>
      <WaveformRuler view={view} widthPx={size.width} range={range} onCenterOn={onCenterOn} />
      <div className='relative'>
        <canvas
          ref={ref}
          className='block h-[120px] w-full touch-none rounded-lg'
          data-testid='waveform-detail-canvas'
        />
        {range &&
          onRangeChange &&
          handles.map((edge) => (
            <WaveformEdgeHandle
              key={edge}
              edge={edge}
              view={view}
              widthPx={size.width}
              duration={duration}
              draft={range}
              fps={fps}
              onDraftChange={onRangeChange}
            />
          ))}
      </div>
    </div>
  );
}
