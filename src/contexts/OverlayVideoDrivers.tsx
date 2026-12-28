/**
 * 責務: 動画の層ごとにドライバ（OverlayVideoLayerDriver）を立てる。画面には何も描かない。
 * 利用元: OverlayPlaybackProvider
 * 注意: 型付き ref の Map は Provider が持つ。Provider 本体の描画中に ref を読まないよう、
 *       読む側をここへ分けている。
 */
import type { RefObject } from 'react';
import { OverlayVideoLayerDriver } from './OverlayVideoLayerDriver';
import type { OverlayHlsDecision } from './overlayHlsLimit';
import type { DriverMode } from './OverlayProviderHelpers';
import type { OverlayLayerStatus } from './OverlayPlaybackContext';
import type { OverlayLayer } from '../utils/overlayLayers';

interface Props {
  layers: OverlayLayer[];
  videoElementsRef: RefObject<Map<string, RefObject<HTMLVideoElement | null>>>;
  decisions: Record<string, OverlayHlsDecision>;
  onReport: (id: string, status: OverlayLayerStatus, mode: DriverMode) => void;
}

export function OverlayVideoDrivers({ layers, videoElementsRef, decisions, onReport }: Props) {
  return layers.map((l) => {
    const ref = videoElementsRef.current.get(l.id);
    if (l.kind !== 'video' || l.audioOnly || !ref) return null;
    return (
      <OverlayVideoLayerDriver
        key={l.id}
        layerId={l.id}
        contentId={l.contentId}
        fileIndex={l.fileIndex}
        videoRef={ref}
        decision={decisions[l.id] ?? 'pending'}
        onReport={onReport}
      />
    );
  });
}
