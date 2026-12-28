/**
 * 責務: メイン再生（音声キュー / 動画セッション）を止めずに、音声の層を重ねて鳴らす。
 * 利用元: AppLayout（#4 で差し込む）
 * 依存: AudioQueueContext / VideoSessionContext（nullable 消費）・overlayLayers（純関数）
 * 注意: 層は保存しない。進捗・閲覧統計・MediaSession は触らない。
 *       メインが無くなったら（useMiniPlayerMode() === null）全部消す。一時停止中は残す。
 *       要素は React の外で作る永続要素。Map<id, RefObject> を ref で持つ。
 */
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState
} from 'react';
import type { ReactNode, RefObject } from 'react';
import { useOverlayMainItem } from './useOverlayMainItem';
import { OverlayActionsContext, OverlayStateContext } from './OverlayPlaybackContext';
import type {
  AddOverlayInput,
  OverlayActionsValue,
  OverlayStateValue
} from './OverlayPlaybackContext';
import {
  createLayer,
  mergeDriverInfo,
  pickLayerStatus,
  pickModes,
  removeDriverInfo,
  syncStageDom
} from './OverlayProviderHelpers';
import type { DriverInfo, DriverMode, StageDomState } from './OverlayProviderHelpers';
import {
  createAudioLayerElement,
  createVideoLayerElement,
  releaseMediaElement
} from './OverlayLayerDrivers';
import { OverlayVideoDrivers } from './OverlayVideoDrivers';
import { useOverlayPauseLink } from './useOverlayPauseLink';
import { decideOverlayHls } from './overlayHlsLimit';
import type { OverlayLayerStatus } from './OverlayPlaybackContext';
import { INITIAL_OVERLAY_STATE, canAddOverlay, overlayReducer } from '../utils/overlayLayers';
import type { OverlayCandidate } from '../utils/overlayLayers';

type ElementRef = RefObject<HTMLMediaElement | null>;

export function OverlayPlaybackProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(overlayReducer, INITIAL_OVERLAY_STATE);
  const elementRefs = useRef(new Map<string, ElementRef>());
  // 動画の層の型付き ref（elementRefs と同じオブジェクト）
  const videoRefs = useRef(new Map<string, RefObject<HTMLVideoElement | null>>());
  const homeHostRef = useRef<HTMLDivElement | null>(null);
  const [driverInfo, setDriverInfo] = useState<DriverInfo>({});

  const { mode, mainItem, mainIsHls } = useOverlayMainItem();
  useOverlayPauseLink(elementRefs);

  // 同期的な連続呼び出しでも最新を読めるよう、判定用の最新値は ref に持つ
  const stateRef = useRef(state);
  const mainRef = useRef(mainItem);
  useEffect(() => {
    stateRef.current = state;
    mainRef.current = mainItem;
  });

  const canAdd = useCallback(
    (candidate: OverlayCandidate) => canAddOverlay(stateRef.current, mainRef.current, candidate),
    []
  );

  const releaseElement = useCallback((id: string) => {
    const ref = elementRefs.current.get(id);
    if (!ref) return;
    if (ref.current) releaseMediaElement(ref.current);
    ref.current = null;
    elementRefs.current.delete(id);
    videoRefs.current.delete(id);
    setDriverInfo((prev) => removeDriverInfo(prev, id));
  }, []);

  const addLayer = useCallback((input: AddOverlayInput) => {
    const result = canAddOverlay(stateRef.current, mainRef.current, input);
    if (!result.ok) return result;
    const layer = createLayer(input);
    if (layer.kind === 'audio' || layer.audioOnly) {
      // クリックの処理の中で同期的に作る（自動再生の許可）。読めない形式は error で知らせる
      const el = createAudioLayerElement(layer);
      const message = layer.audioOnly
        ? 'この形式の動画は音だけでも再生できません'
        : '再生できない形式です';
      el.addEventListener('error', () => {
        if (!elementRefs.current.has(layer.id)) return;
        setDriverInfo((prev) =>
          mergeDriverInfo(prev, layer.id, { status: 'error', errorMessage: message }, null)
        );
      });
      elementRefs.current.set(layer.id, { current: el });
    } else {
      const ref: RefObject<HTMLVideoElement | null> = {
        current: createVideoLayerElement(layer, homeHostRef.current)
      };
      videoRefs.current.set(layer.id, ref);
      elementRefs.current.set(layer.id, ref);
    }
    // 同じ tick の 2 回目の判定に効くよう、dispatch 前に ref も進める
    stateRef.current = overlayReducer(stateRef.current, { type: 'add', layer });
    dispatch({ type: 'add', layer });
    return result;
  }, []);

  const removeLayer = useCallback(
    (id: string) => {
      releaseElement(id);
      stateRef.current = overlayReducer(stateRef.current, { type: 'remove', id });
      dispatch({ type: 'remove', id });
    },
    [releaseElement]
  );

  const setLoop = useCallback((id: string, loop: boolean) => {
    const el = elementRefs.current.get(id)?.current;
    if (el) el.loop = loop;
    dispatch({ type: 'setLoop', id, loop });
  }, []);

  const setStage = useCallback((id: string) => dispatch({ type: 'setStage', id }), []);

  const clearAll = useCallback(() => {
    for (const id of [...elementRefs.current.keys()]) releaseElement(id);
    stateRef.current = INITIAL_OVERLAY_STATE;
    dispatch({ type: 'clear' });
  }, [releaseElement]);

  const getLayerElementRef = useCallback((id: string): ElementRef => {
    let ref = elementRefs.current.get(id);
    if (!ref) {
      ref = { current: null };
      elementRefs.current.set(id, ref);
    }
    return ref;
  }, []);

  // メインが無くなったら全部消す（一時停止中は mode が残るので消えない）
  useEffect(() => {
    if (mode === null && stateRef.current.layers.length > 0) clearAll();
  }, [mode, clearAll]);

  // アンマウント時に鳴っている要素を全部止める
  useEffect(() => {
    const refs = elementRefs.current;
    return () => {
      for (const ref of refs.values()) {
        if (ref.current) releaseMediaElement(ref.current);
      }
      refs.clear();
    };
  }, []);

  // ステージ: 層の要素を container へ付け替える（DOM 操作は syncStageDom）
  const stageRef = useRef<StageDomState>({
    container: null,
    stagedId: null,
    wantId: state.stageLayerId
  });
  const syncStage = useCallback(
    () => syncStageDom(stageRef.current, elementRefs.current, homeHostRef.current),
    []
  );
  useLayoutEffect(() => {
    stageRef.current.wantId = state.stageLayerId;
    syncStage();
  }, [state.stageLayerId, syncStage]);
  const mountStage = useCallback(
    (container: HTMLElement) => {
      stageRef.current.container = container;
      syncStage();
    },
    [syncStage]
  );
  const returnStage = useCallback(() => {
    stageRef.current.container = null;
    syncStage();
  }, [syncStage]);

  const reportLayer = useCallback(
    (id: string, status: OverlayLayerStatus, driverMode: DriverMode) =>
      setDriverInfo((prev) => mergeDriverInfo(prev, id, status, driverMode)),
    []
  );

  const layerStatus = useMemo(
    () => pickLayerStatus(state.layers, driverInfo),
    [state.layers, driverInfo]
  );

  const decisions = useMemo(
    () => decideOverlayHls(state.layers, pickModes(driverInfo), mainIsHls),
    [state.layers, driverInfo, mainIsHls]
  );

  // 操作は参照が安定した関数だけ。状態が変わっても値は変わらない
  const actions = useMemo<OverlayActionsValue>(
    () => ({
      addLayer,
      removeLayer,
      setLoop,
      setStage,
      clearAll,
      getLayerElementRef,
      mountStage,
      returnStage,
      canAdd
    }),
    [
      addLayer,
      removeLayer,
      setLoop,
      setStage,
      clearAll,
      getLayerElementRef,
      mountStage,
      returnStage,
      canAdd
    ]
  );
  const overlayState = useMemo<OverlayStateValue>(
    () => ({ layers: state.layers, stageLayerId: state.stageLayerId, mainItem, layerStatus }),
    [state.layers, state.stageLayerId, mainItem, layerStatus]
  );

  return (
    <OverlayActionsContext.Provider value={actions}>
      <OverlayStateContext.Provider value={overlayState}>
        {children}
        {/* 動画の層の永続要素の置き場（画面には出さない）。ステージへ付け替えた要素もここへ戻る */}
        <div
          ref={homeHostRef}
          aria-hidden
          className='pointer-events-none fixed h-px w-px opacity-0'
        />
        <OverlayVideoDrivers
          layers={state.layers}
          videoElementsRef={videoRefs}
          decisions={decisions}
          onReport={reportLayer}
        />
      </OverlayStateContext.Provider>
    </OverlayActionsContext.Provider>
  );
}
