/**
 * 責務: 波形上の A/B ハンドルのドラッグを、区間の下書き（draft）の更新へ変換する
 * 利用元: WaveformEdgeHandle
 * 依存: utils/loopDraft（setDraftEdge / snapToFrame）/ utils/waveformView（xToTime）
 * 注意:
 *   - 時刻はハンドルの親要素（波形の領域）の左端を基準に xToTime で出す。親は波形と同じ幅であること
 *   - fps があれば（動画）コマ頭へ吸着してから setDraftEdge に渡す。音声は fps なし
 *   - pointerdown で stopPropagation し、setPointerCapture でハンドルが握り続ける
 *     （波形のホイール / ドラッグ移動の配線とは別要素なので衝突しないが、念のため伝播も止める）
 *   - ドラッグ中かどうかは ref（表示に使わない）。draft は呼び出し側が持ち、最新値を props で受ける
 */
import { useRef, type PointerEvent } from 'react';
import { setDraftEdge, snapToFrame, type LoopDraft } from '../../utils/loopDraft';
import { xToTime, type WaveformView } from '../../utils/waveformView';

interface Args {
  edge: 'a' | 'b';
  view: WaveformView;
  duration: number;
  draft: LoopDraft;
  fps?: number;
  onDraftChange: (d: LoopDraft) => void;
}

export function useEdgeHandleDrag({ edge, view, duration, draft, fps, onDraftChange }: Args) {
  const dragging = useRef(false);

  const onPointerDown = (e: PointerEvent<HTMLElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    dragging.current = true;
  };

  const onPointerMove = (e: PointerEvent<HTMLElement>) => {
    if (!dragging.current) return;
    const rect = e.currentTarget.parentElement?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const raw = xToTime(e.clientX - rect.left, view, rect.width);
    const t = fps ? snapToFrame(raw, fps) : raw;
    onDraftChange(setDraftEdge(draft, edge, t, duration));
  };

  const end = () => {
    dragging.current = false;
  };

  return { onPointerDown, onPointerMove, onPointerUp: end, onPointerCancel: end };
}
