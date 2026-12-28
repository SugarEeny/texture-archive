/**
 * 区間の詳細調整モーダルのミニマップ（全体の波形 + 表示範囲の枠）。
 * 枠のドラッグで表示位置を動かし、地のクリックでその時刻を表示の中央へ寄せる。
 */
import { useEffect, useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { useCanvasSize } from '@/hooks/useCanvasSize';
import { useWaveformColors } from '@/hooks/viewer/useWaveformColors';
import type { WaveformPeaks } from '@/types/waveform';
import { columnsFor, pickLevel } from '@/utils/waveformPeaks';
import { drawWaveform } from '@/utils/waveformDraw';
import { clampView, pan, timeToX, xToTime, type WaveformView } from '@/utils/waveformView';

interface Props {
  levels: WaveformPeaks[];
  duration: number;
  view: WaveformView;
  /** 区間 [a, b]（秒）。未確定なら null */
  range: { a: number; b: number } | null;
  onViewChange: (view: WaveformView) => void;
}

export function WaveformMinimap({ levels, duration, view, range, onViewChange }: Props) {
  const { ref: canvasRef, size } = useCanvasSize<HTMLCanvasElement>();
  const colors = useWaveformColors();
  // 枠のドラッグ中だけ使う値。表示に使わないので state ではなく ref
  const drag = useRef<{ startX: number; startView: WaveformView } | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || size.width === 0 || levels.length === 0 || !(duration > 0)) return;
    canvas.width = size.width * size.dpr;
    canvas.height = size.height * size.dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const full = { startSec: 0, spanSec: duration };
    const { peaks } = pickLevel(levels, duration / size.width);
    drawWaveform(ctx, {
      width: size.width,
      height: size.height,
      dpr: size.dpr,
      columns: columnsFor(peaks, full, size.width),
      colors,
      rangeX: range
        ? { x0: timeToX(range.a, full, size.width), x1: timeToX(range.b, full, size.width) }
        : null
    });
  }, [canvasRef, size, levels, duration, range, colors]);

  const frameStart = (e: PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    drag.current = { startX: e.clientX, startView: view };
  };
  const frameMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || size.width === 0) return;
    const deltaSec = ((e.clientX - d.startX) / size.width) * duration;
    onViewChange(pan(d.startView, deltaSec, duration));
  };
  const frameEnd = () => {
    drag.current = null;
  };
  const frameKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const step = view.spanSec * (e.shiftKey ? 1 : 0.1);
    onViewChange(pan(view, e.key === 'ArrowLeft' ? -step : step, duration));
  };
  const groundClick = (e: PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const t = xToTime(e.clientX - rect.left, { startSec: 0, spanSec: duration }, rect.width);
    onViewChange(clampView({ startSec: t - view.spanSec / 2, spanSec: view.spanSec }, duration));
  };

  const left = duration > 0 ? (view.startSec / duration) * 100 : 0;
  const width = duration > 0 ? (view.spanSec / duration) * 100 : 100;

  return (
    <div
      className='relative h-6 w-full touch-none overflow-hidden rounded-lg'
      data-testid='waveform-minimap'
      onPointerDown={groundClick}
    >
      <canvas ref={canvasRef} className='block h-full w-full' />
      <div
        role='slider'
        tabIndex={0}
        aria-label='表示範囲（ドラッグで移動）'
        aria-valuemin={0}
        aria-valuemax={duration}
        aria-valuenow={view.startSec}
        className='absolute inset-y-0 touch-none rounded-lg border border-foreground/70 bg-foreground/10'
        style={{ left: `${left}%`, width: `${width}%` }}
        onPointerDown={frameStart}
        onPointerMove={frameMove}
        onPointerUp={frameEnd}
        onPointerCancel={frameEnd}
        onKeyDown={frameKey}
      />
    </div>
  );
}
