/**
 * 責務: 動画の層 1 本の再生ソース（原画質の直 MP4 / HLS）を永続 <video> へ接続し、状態を報告する。
 *       画面には何も描かない。
 * 利用元: OverlayPlaybackProvider（動画の層ごとに 1 つ描く）
 * 依存: useVideoDescriptor / useVideoPlayback（どちらも進捗保存・MediaSession を内部で呼ばない）
 * 注意: HLS の同時数判定が済むまで（decision==='pending'）と block の間は src を貼らない。
 *       読めない形式は video の error イベントで error にし、自動では消さない。
 */
import { useEffect, useState } from 'react';
import type { RefObject } from 'react';
import { useVideoDescriptor } from '../hooks/viewer/useVideoDescriptor';
import { useVideoPlayback } from '../hooks/viewer/useVideoPlayback';
import { OVERLAY_HLS_LIMIT_MESSAGE } from './overlayHlsLimit';
import type { OverlayHlsDecision } from './overlayHlsLimit';
import type { OverlayLayerStatus } from './OverlayPlaybackContext';

export interface OverlayVideoLayerDriverProps {
  layerId: string;
  contentId: number;
  fileIndex: number;
  videoRef: RefObject<HTMLVideoElement | null>;
  decision: OverlayHlsDecision;
  onReport: (id: string, status: OverlayLayerStatus, mode: 'direct' | 'hls' | null) => void;
}

export function OverlayVideoLayerDriver({
  layerId,
  contentId,
  fileIndex,
  videoRef,
  decision,
  onReport
}: OverlayVideoLayerDriverProps) {
  const { descriptor, error } = useVideoDescriptor(contentId, 'original', fileIndex);
  useVideoPlayback(videoRef, decision === 'allow' ? descriptor : null);

  const [elementError, setElementError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const onError = () => setElementError('この動画は再生できません');
    const onCanPlay = () => setReady(true);
    v.addEventListener('error', onError);
    v.addEventListener('canplay', onCanPlay);
    return () => {
      v.removeEventListener('error', onError);
      v.removeEventListener('canplay', onCanPlay);
    };
  }, [videoRef]);

  const errorMessage =
    decision === 'block' ? OVERLAY_HLS_LIMIT_MESSAGE : (error ?? elementError ?? null);
  const state = errorMessage ? 'error' : ready ? 'ready' : 'loading';
  const mode = descriptor?.mode ?? null;

  useEffect(() => {
    onReport(
      layerId,
      state === 'error' ? { status: 'error', errorMessage: errorMessage ?? '' } : { status: state },
      mode
    );
  }, [layerId, state, errorMessage, mode, onReport]);

  return null;
}
