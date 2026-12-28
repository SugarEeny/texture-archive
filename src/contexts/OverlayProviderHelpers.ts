/**
 * 責務: OverlayPlaybackProvider から切り出した、React に依存しない小さな関数群。
 *       層の組み立て・ステージの DOM 付け替え・ドライバ報告の保持。
 * 利用元: OverlayPlaybackProvider
 * 注意: ref は持たない。ステージの状態は呼び出し側が持つ可変オブジェクトを受け取る。
 */
import type { AddOverlayInput, OverlayLayerStatus } from './OverlayPlaybackContext';
import { prefersAudioOnlyVideoLayers } from '../utils/mediaVolumeSupport';
import type { OverlayLayer } from '../utils/overlayLayers';

/** crypto.randomUUID が無い環境でも衝突しにくい層 id を作る */
export function newLayerId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `layer-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** 追加の入力から層を作る（loop は既定 true） */
export function createLayer(input: AddOverlayInput): OverlayLayer {
  return {
    id: newLayerId(),
    kind: input.kind,
    contentId: input.contentId,
    fileIndex: input.fileIndex,
    title: input.title,
    thumbnailUrl: input.thumbnailUrl,
    durationMs: input.durationMs ?? null,
    loop: true,
    ...(input.kind === 'video' && prefersAudioOnlyVideoLayers() ? { audioOnly: true } : {})
  };
}

/** ステージの付け替え状態（呼び出し側が useRef で 1 つ持つ） */
export interface StageDomState {
  container: HTMLElement | null;
  /** 今ステージへ付けている層 id */
  stagedId: string | null;
  /** ステージに出したい層 id */
  wantId: string | null;
}

/**
 * 状態に合わせて要素を付け替える。外す要素は必ず home へ戻す
 * （DOM から外れた <video> は一時停止されるため。appendChild は移動なので外れる瞬間は無い）。
 */
export function syncStageDom(
  stage: StageDomState,
  elements: Map<string, { current: HTMLMediaElement | null }>,
  home: HTMLElement | null
): void {
  const { container } = stage;
  const want = container ? stage.wantId : null;
  const prev = stage.stagedId;
  if (prev && prev !== want) {
    const el = elements.get(prev)?.current;
    if (el) home?.appendChild(el);
    stage.stagedId = null;
  }
  if (want && container) {
    const el = elements.get(want)?.current;
    if (el && el.parentElement !== container) container.appendChild(el);
    stage.stagedId = el ? want : null;
  }
}

export type DriverMode = 'direct' | 'hls' | null;
export type DriverInfo = Record<string, { status: OverlayLayerStatus; mode: DriverMode }>;

/** ドライバの報告を取り込む（同じ内容なら同じ参照を返して再レンダーを避ける） */
export function mergeDriverInfo(
  prev: DriverInfo,
  id: string,
  status: OverlayLayerStatus,
  mode: DriverMode
): DriverInfo {
  const cur = prev[id];
  if (cur && cur.mode === mode && JSON.stringify(cur.status) === JSON.stringify(status)) {
    return prev;
  }
  return { ...prev, [id]: { status, mode } };
}

export function removeDriverInfo(prev: DriverInfo, id: string): DriverInfo {
  if (!(id in prev)) return prev;
  const { [id]: _removed, ...rest } = prev;
  return rest;
}

/** 現在の層だけの id → 状態 */
export function pickLayerStatus(
  layers: { id: string }[],
  info: DriverInfo
): Record<string, OverlayLayerStatus> {
  const out: Record<string, OverlayLayerStatus> = {};
  for (const l of layers) if (info[l.id]) out[l.id] = info[l.id].status;
  return out;
}

export function pickModes(info: DriverInfo): Record<string, DriverMode> {
  const out: Record<string, DriverMode> = {};
  for (const [id, v] of Object.entries(info)) out[id] = v.mode;
  return out;
}
