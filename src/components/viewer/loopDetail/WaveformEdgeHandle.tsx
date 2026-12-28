/** 拡大波形の上に重ねる A/B ハンドル（DOM）。ドラッグで端を動かす。画面外なら描かない。 */
import { useEdgeHandleDrag } from '@/hooks/viewer/useEdgeHandleDrag';
import type { LoopDraft } from '@/utils/loopDraft';
import { timeToX, type WaveformView } from '@/utils/waveformView';

interface Props {
  edge: 'a' | 'b';
  view: WaveformView;
  widthPx: number;
  duration: number;
  draft: LoopDraft;
  fps?: number;
  onDraftChange: (d: LoopDraft) => void;
}

export function WaveformEdgeHandle({
  edge,
  view,
  widthPx,
  duration,
  draft,
  fps,
  onDraftChange
}: Props) {
  const drag = useEdgeHandleDrag({ edge, view, duration, draft, fps, onDraftChange });
  const x = timeToX(draft[edge], view, widthPx);
  if (widthPx <= 0 || x < 0 || x > widthPx) return null;
  const label = edge === 'a' ? 'A 端（ドラッグで調整）' : 'B 端（ドラッグで調整）';
  return (
    <div
      role='img'
      aria-label={label}
      data-testid={`waveform-handle-${edge}`}
      className='absolute inset-y-0 z-10 w-4 -translate-x-1/2 cursor-ew-resize touch-none'
      style={{ left: x }}
      {...drag}
    >
      <div className='mx-auto h-full w-0.5 bg-primary' />
      <div className='absolute top-0 left-1/2 h-4 w-2.5 -translate-x-1/2 rounded-sm bg-primary' />
    </div>
  );
}
