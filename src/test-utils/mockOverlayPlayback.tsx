import { vi } from 'vitest';
import type { ReactNode, RefObject } from 'react';
import {
  OverlayActionsContext,
  OverlayStateContext,
  type OverlayActionsValue,
  type OverlayStateValue
} from '../contexts/OverlayPlaybackContext';
import type { OverlayLayer } from '../utils/overlayLayers';

export function createMockOverlayLayer(overrides: Partial<OverlayLayer> = {}): OverlayLayer {
  return {
    id: 'a:1:0',
    kind: 'audio',
    contentId: 1,
    fileIndex: 0,
    title: '雨音',
    thumbnailUrl: '/thumb/1.jpg',
    durationMs: 60000,
    loop: false,
    ...overrides
  };
}

/** 層ごとに安定した ref を返す getLayerElementRef を作る（要素は指定が無ければ <audio>） */
export function createLayerRefGetter(elements: Record<string, HTMLMediaElement> = {}) {
  const refs = new Map<string, RefObject<HTMLMediaElement | null>>();
  return (id: string) => {
    let ref = refs.get(id);
    if (!ref) {
      ref = { current: elements[id] ?? document.createElement('audio') };
      refs.set(id, ref);
    }
    return ref;
  };
}

/** テストで一括して作る値（状態 + 操作）。Provider が 2 つの Context へ分けて渡す */
export type OverlayPlaybackMockValue = OverlayStateValue & OverlayActionsValue;

export function createMockOverlayPlaybackValue(
  overrides: Partial<OverlayPlaybackMockValue> = {}
): OverlayPlaybackMockValue {
  return {
    layers: [],
    stageLayerId: null,
    mainItem: null,
    layerStatus: {},
    addLayer: vi.fn(() => ({ ok: true as const })),
    removeLayer: vi.fn(),
    setLoop: vi.fn(),
    setStage: vi.fn(),
    clearAll: vi.fn(),
    getLayerElementRef: createLayerRefGetter(),
    mountStage: vi.fn(),
    returnStage: vi.fn(),
    canAdd: vi.fn(() => ({ ok: true as const })),
    ...overrides
  };
}

export function OverlayPlaybackMockProvider({
  value,
  children
}: {
  value: OverlayPlaybackMockValue;
  children: ReactNode;
}) {
  const { layers, stageLayerId, mainItem, layerStatus, ...ops } = value;
  const actions: OverlayActionsValue = ops;
  const state: OverlayStateValue = { layers, stageLayerId, mainItem, layerStatus };
  return (
    <OverlayActionsContext.Provider value={actions}>
      <OverlayStateContext.Provider value={state}>{children}</OverlayStateContext.Provider>
    </OverlayActionsContext.Provider>
  );
}
