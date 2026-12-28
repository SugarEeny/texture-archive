/**
 * 責務: 重ねて再生（動画・音声の多重再生）の Context 定義と consumer hook。
 *       Provider 本体は OverlayPlaybackProvider.tsx（react-refresh 対応で分離）。
 * 利用元: 重ねて再生の UI（層の一覧・ステージ）/ useOverlayEntry / OverlayPlaybackProvider（供給）
 * 注意: Context は 2 分割。操作（参照が安定した関数だけ）と状態（layers など変わる値）を分け、
 *       操作しか使わない消費者が状態の変化で再レンダーされないようにする。
 *       再生位置はどちらにも載せない。表示側が getLayerElementRef の ref を
 *       useVideoController に渡して自分で購読する（HTMLMediaElement なら音声でも使える）。
 */
import { createContext, useContext } from 'react';
import type { RefObject } from 'react';
import type {
  CanAddOverlayResult,
  MainItemRef,
  OverlayCandidate,
  OverlayLayer
} from '../utils/overlayLayers';

/** 層を足す入力。候補 + 表示用の情報 */
export interface AddOverlayInput extends OverlayCandidate {
  title: string;
  thumbnailUrl: string | null;
  durationMs?: number | null;
}

/** 層の読み込み状態。動画の層だけが持つ（音声は未報告 = undefined） */
export type OverlayLayerStatus =
  { status: 'loading' | 'ready' } | { status: 'error'; errorMessage: string };

/** 状態（変わる値）。層の増減・ステージ・メインの項目・読み込み状態で更新される */
export interface OverlayStateValue {
  layers: OverlayLayer[];
  stageLayerId: string | null;
  /** メインで今再生している項目（無ければ null） */
  mainItem: MainItemRef;
  /** 動画の層の状態（id → 状態）。error の層は自動では消えない */
  layerStatus: Record<string, OverlayLayerStatus>;
}

/** 操作（参照は Provider の生涯ずっと安定。値が変わらないので購読しても再レンダーされない） */
export interface OverlayActionsValue {
  /** クリックの処理の中で同期的に呼ぶこと（自動再生の許可を使うため） */
  addLayer: (input: AddOverlayInput) => CanAddOverlayResult;
  removeLayer: (id: string) => void;
  setLoop: (id: string, loop: boolean) => void;
  setStage: (id: string) => void;
  clearAll: () => void;
  /** 層の永続要素への参照。同じ id には同じ RefObject を返す */
  getLayerElementRef: (id: string) => RefObject<HTMLMediaElement | null>;
  /** ステージの層の要素を container へ移す。層が変われば前の要素は home へ戻る */
  mountStage: (container: HTMLElement) => void;
  /** ステージの要素を home へ戻す。親が消える前（useLayoutEffect の cleanup）で呼ぶ */
  returnStage: () => void;
  /** 今の状態で追加できるか（最新の ref を読む。描画の表示判定には useOverlayEntry を使う） */
  canAdd: (candidate: OverlayCandidate) => CanAddOverlayResult;
}

export const OverlayStateContext = createContext<OverlayStateValue | null>(null);
export const OverlayActionsContext = createContext<OverlayActionsValue | null>(null);

/** Provider 外では null（単体テスト・メイン無しの画面向け） */
export function useOverlayStateOptional(): OverlayStateValue | null {
  return useContext(OverlayStateContext);
}

export function useOverlayState(): OverlayStateValue {
  const ctx = useContext(OverlayStateContext);
  if (!ctx) throw new Error('useOverlayState must be used within OverlayPlaybackProvider');
  return ctx;
}

export function useOverlayActionsOptional(): OverlayActionsValue | null {
  return useContext(OverlayActionsContext);
}

export function useOverlayActions(): OverlayActionsValue {
  const ctx = useContext(OverlayActionsContext);
  if (!ctx) throw new Error('useOverlayActions must be used within OverlayPlaybackProvider');
  return ctx;
}
