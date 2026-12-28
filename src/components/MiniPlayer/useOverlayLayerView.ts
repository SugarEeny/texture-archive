/**
 * 責務: 重ねて再生の 1 層の行（通常 / 詰めた行）に共通の、再生状態の購読と操作をまとめる。
 * 利用元: OverlayLayerRow / OverlayLayerRowCompact
 * 依存: 層の永続要素（getLayerElementRef）を useVideoController で購読 / OVERLAY_PERSISTENCE（保存しない）
 * 注意: 再生位置は行の中で購読する（Context に載せない）。
 */
import { Film, Music } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useOverlayActions, useOverlayState } from '../../contexts/OverlayPlaybackContext';
import { OVERLAY_PERSISTENCE } from '../../contexts/overlayPersistence';
import { useVideoController } from '../../hooks/viewer/useVideoController';
import { useSeekScrub } from '../../hooks/viewer/useSeekScrub';
import type { VideoController } from '../../hooks/viewer/useVideoController';
import type { SeekScrubHandlers } from '../../hooks/viewer/useSeekScrub';
import type { OverlayLayer } from '../../utils/overlayLayers';

export interface OverlayLayerView {
  layer: OverlayLayer;
  c: VideoController;
  scrub: SeekScrubHandlers;
  errorMessage: string | null;
  isLoading: boolean;
  /** error の層は再生・シークを無効にする（外すは有効） */
  disabled: boolean;
  total: number;
  position: number;
  kindLabel: string;
  KindIcon: LucideIcon;
  canStage: boolean;
  onStage: boolean;
  remove: () => void;
  toggleLoop: () => void;
  setStage: () => void;
}

export function useOverlayLayerView(layer: OverlayLayer): OverlayLayerView {
  const o = useOverlayActions();
  const overlay = useOverlayState();
  const c = useVideoController(o.getLayerElementRef(layer.id), OVERLAY_PERSISTENCE);
  const scrub = useSeekScrub(c.seek);
  const status = overlay.layerStatus[layer.id];
  const errorMessage = status && 'errorMessage' in status ? status.errorMessage : null;
  return {
    layer,
    c,
    scrub,
    errorMessage,
    isLoading: !errorMessage && (status?.status === 'loading' || c.buffering),
    disabled: errorMessage !== null,
    total: c.duration || (layer.durationMs ?? 0) / 1000,
    position: scrub.scrubSec ?? c.currentTime,
    kindLabel: layer.kind === 'video' ? (layer.audioOnly ? '動画・音だけ' : '動画') : '音声',
    KindIcon: layer.kind === 'video' ? Film : Music,
    canStage: layer.kind === 'video' && !layer.audioOnly,
    onStage: overlay.stageLayerId === layer.id,
    remove: () => o.removeLayer(layer.id),
    toggleLoop: () => o.setLoop(layer.id, !layer.loop),
    setStage: () => o.setStage(layer.id)
  };
}
