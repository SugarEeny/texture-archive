/**
 * 責務: 「重ねて再生」の入口（詳細のボタン / カードのメニュー）の出し分けと追加操作。
 * 利用元: DetailRailActions / ContentCardContextMenuContent
 * 依存: OverlayPlaybackContext の状態と操作（どちらも nullable 消費。再生位置は読まない）/ overlayLayers
 * 注意: Provider 外（テスト等）でも throw せず available=false。
 *       可否は Context の layers / mainItem から render 時に純関数で導く（Provider 内の ref は
 *       commit 後にしか更新されないので使わない）。
 *       add はクリックの処理の中で同期的に addLayer を呼ぶこと（自動再生の許可のため。
 *       非同期処理を挟まない）。拒否された時は何もしない（Provider 側で再判定される）。
 */
import { useCallback, useMemo } from 'react';
import {
  useOverlayActionsOptional,
  useOverlayStateOptional
} from '../contexts/OverlayPlaybackContext';
import { isAudioContentType, isVideoContentType } from '../utils/contentTypeGroups';
import {
  canAddOverlay,
  overlayRejectReasonLabel,
  type OverlayCandidate,
  type OverlayLayerKind
} from '../utils/overlayLayers';

export interface OverlayEntryTarget {
  contentTypeId: string | undefined;
  contentId: number;
  fileIndex: number;
  title: string;
  thumbnailUrl: string | null;
  durationMs: number | null;
}

export interface OverlayEntry {
  /** 作品の種類が重ねられる（音声 / 動画）かつ Provider がある。ボタンを出すかの判断に使う */
  supported: boolean;
  /** 今追加できる */
  available: boolean;
  /** 追加できない理由（できる時・対象外の時は null） */
  reason: string | null;
  add: () => void;
}

function kindOf(typeId: string | undefined): OverlayLayerKind | null {
  if (isAudioContentType(typeId)) return 'audio';
  if (isVideoContentType(typeId)) return 'video';
  return null;
}

export function useOverlayEntry(target: OverlayEntryTarget | null): OverlayEntry {
  const ctx = useOverlayStateOptional();
  const actions = useOverlayActionsOptional();
  const kind = target ? kindOf(target.contentTypeId) : null;
  const contentId = target?.contentId;
  const fileIndex = target?.fileIndex;

  const candidate = useMemo<OverlayCandidate | null>(
    () =>
      kind && contentId !== undefined && fileIndex !== undefined
        ? { kind, contentId, fileIndex }
        : null,
    [kind, contentId, fileIndex]
  );

  const result = useMemo(() => {
    if (!ctx || !candidate) return null;
    return canAddOverlay(
      { layers: ctx.layers, stageLayerId: ctx.stageLayerId },
      ctx.mainItem,
      candidate
    );
  }, [ctx, candidate]);

  const addLayer = actions?.addLayer;
  const title = target?.title ?? '';
  const thumbnailUrl = target?.thumbnailUrl ?? null;
  const durationMs = target?.durationMs ?? null;
  const add = useCallback(() => {
    if (!addLayer || !candidate) return;
    addLayer({ ...candidate, title, thumbnailUrl, durationMs });
  }, [addLayer, candidate, title, thumbnailUrl, durationMs]);

  return {
    supported: result !== null,
    available: result?.ok === true,
    reason: result && !result.ok ? overlayRejectReasonLabel(result.reason) : null,
    add
  };
}
