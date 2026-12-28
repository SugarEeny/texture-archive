/**
 * 重ねて再生（動画・音声の多重再生）の層の純粋ロジック。
 * 層は保存しない。上限は全体 4・うち動画 2。
 */

export type OverlayLayerKind = 'audio' | 'video';

export interface OverlayLayer {
  id: string;
  kind: OverlayLayerKind;
  contentId: number;
  fileIndex: number;
  title: string;
  thumbnailUrl: string | null;
  durationMs?: number | null;
  loop: boolean;
  /** 動画を映像なしの音だけで鳴らす層（iOS）。ステージには出さない */
  audioOnly?: boolean;
}

export interface OverlayState {
  layers: OverlayLayer[];
  stageLayerId: string | null;
}

/** メインで今再生している項目 */
export type MainItemRef = { contentId: number; fileIndex: number } | null;

export interface OverlayCandidate {
  kind: OverlayLayerKind;
  contentId: number;
  fileIndex: number;
}

export type OverlayRejectReason =
  'no-main' | 'same-as-main' | 'duplicate' | 'limit' | 'video-limit';

export type CanAddOverlayResult = { ok: true } | { ok: false; reason: OverlayRejectReason };

export const OVERLAY_MAX_LAYERS = 4;
export const OVERLAY_MAX_VIDEO_LAYERS = 2;

export const INITIAL_OVERLAY_STATE: OverlayState = { layers: [], stageLayerId: null };

/** 層を足せるか。判定順は no-main → same-as-main → duplicate → limit → video-limit */
export function canAddOverlay(
  state: OverlayState,
  main: MainItemRef,
  candidate: OverlayCandidate
): CanAddOverlayResult {
  if (!main) return { ok: false, reason: 'no-main' };
  const same = (c: { contentId: number; fileIndex: number }) =>
    c.contentId === candidate.contentId && c.fileIndex === candidate.fileIndex;
  if (same(main)) return { ok: false, reason: 'same-as-main' };
  if (state.layers.some(same)) return { ok: false, reason: 'duplicate' };
  if (state.layers.length >= OVERLAY_MAX_LAYERS) return { ok: false, reason: 'limit' };
  if (
    candidate.kind === 'video' &&
    state.layers.filter((l) => l.kind === 'video').length >= OVERLAY_MAX_VIDEO_LAYERS
  ) {
    return { ok: false, reason: 'video-limit' };
  }
  return { ok: true };
}

const REJECT_LABELS: Record<OverlayRejectReason, string> = {
  'no-main': '再生中のものがある時だけ重ねられます',
  'same-as-main': '今再生しているファイルです',
  duplicate: 'すでに重ねています',
  limit: `重ねられるのは ${OVERLAY_MAX_LAYERS} 本までです`,
  'video-limit': `動画を重ねられるのは ${OVERLAY_MAX_VIDEO_LAYERS} 本までです`
};

export function overlayRejectReasonLabel(reason: OverlayRejectReason): string {
  return REJECT_LABELS[reason];
}

/** removedId を除いた残りの video の先頭 id（無ければ null） */
export function nextStageCandidate(layers: OverlayLayer[], removedId: string): string | null {
  return layers.find((l) => l.kind === 'video' && !l.audioOnly && l.id !== removedId)?.id ?? null;
}

export type OverlayAction =
  | { type: 'add'; layer: OverlayLayer }
  | { type: 'remove'; id: string }
  | { type: 'setLoop'; id: string; loop: boolean }
  | { type: 'setStage'; id: string }
  | { type: 'clear' };

export function overlayReducer(state: OverlayState, action: OverlayAction): OverlayState {
  switch (action.type) {
    case 'add': {
      const stage =
        action.layer.kind === 'video' && !action.layer.audioOnly && state.stageLayerId === null
          ? action.layer.id
          : state.stageLayerId;
      return { layers: [...state.layers, action.layer], stageLayerId: stage };
    }
    case 'remove': {
      if (!state.layers.some((l) => l.id === action.id)) return state;
      const stage =
        state.stageLayerId === action.id
          ? nextStageCandidate(state.layers, action.id)
          : state.stageLayerId;
      return { layers: state.layers.filter((l) => l.id !== action.id), stageLayerId: stage };
    }
    case 'setLoop': {
      const target = state.layers.find((l) => l.id === action.id);
      if (!target || target.loop === action.loop) return state;
      return {
        ...state,
        layers: state.layers.map((l) => (l.id === action.id ? { ...l, loop: action.loop } : l))
      };
    }
    case 'setStage': {
      const target = state.layers.find((l) => l.id === action.id);
      if (
        !target ||
        target.kind !== 'video' ||
        target.audioOnly ||
        state.stageLayerId === action.id
      ) {
        return state;
      }
      return { ...state, stageLayerId: action.id };
    }
    case 'clear':
      return state.layers.length === 0 && state.stageLayerId === null
        ? state
        : INITIAL_OVERLAY_STATE;
  }
}
