/**
 * 責務: psd レイヤーパネル（帯 / すべてのレイヤー）の状態を束ねる。開閉・表示モード・
 *       反転集合を持ち、`usePsdLayerTree` / `usePsdLayerComposite` を内部で使って
 *       木の取得と合成画像の確定を配線する
 * 利用元: useViewerOrchestrator（手順18予定。orch.psdLayers として配線）
 * 依存: usePsdLayerTree（木の取得）/ usePsdLayerComposite（合成画像の確定）/
 *       toggleFlip・pendingIds（utils/psdLayerTree.ts の純関数）
 * 注意:
 *   - **`open` は利用者の意思としてページを跨いでも保つ**（`useDiffStrip` の帯と同じ形）。
 *     対象ページが無いときは `visible = open && 対象ページがある` で非表示にするだけで、
 *     `open` 自体はリセットしない（対象が戻れば自動的に再び見える）
 *   - **反転集合は `{ key: contentId:page, ids }` を持ち、鍵が違えば空集合を導出する**
 *     （`usePsdPageReveal.ts` / `usePsdLayerComposite.ts` と同じ「鍵不一致は導出」の形。
 *     effect によるリセットはしない）。これによりページを移ると保存時の状態
 *     （反転なし）に戻る。`toggle`/`reset` は対象ページが無い、または木が未取得のときは
 *     何もしない
 *   - 木の取得は `open && 対象ページがある` のときだけ enable する（帯を閉じている間は
 *     取得しない）。合成は `open` に関係なく `flips` が非空である限り走る（帯を閉じても
 *     反転は保たれ、表示中のページ画像は反転を反映し続ける必要があるため）。ただし
 *     対象ページが無いときは `flips` が必ず空集合に導出されるので、実質的に合成も走らない
 *   - `pendingIds` は「望む反転（`flips`）」と「合成 API が確定済みの反転
 *     （`composite.applied`）」の対称差（スピナーを出すピル）
 */
import { useCallback, useMemo, useState } from 'react';
import { usePsdLayerTree, type PsdLayerTreeStatus } from './usePsdLayerTree';
import { usePsdLayerComposite } from './usePsdLayerComposite';
import { toggleFlip, pendingIds as derivePendingIds } from '../../utils/psdLayerTree';
import type { PsdPageLayersResponse } from '../../types/psdLayers';

const EMPTY_SET: ReadonlySet<number> = new Set();

export type PsdLayerPanelMode = 'chips' | 'tree';

interface FlipsState {
  key: string | null;
  ids: ReadonlySet<number>;
}
const IDLE_FLIPS: FlipsState = { key: null, ids: EMPTY_SET };

export interface PsdLayerPanelTreeState {
  data: PsdPageLayersResponse | null;
  status: PsdLayerTreeStatus;
  error: string | null;
  retry: () => void;
}

export interface PsdLayerPanelCompositeState {
  pending: boolean;
  error: string | null;
  retry: () => void;
}

export interface PsdLayerPanelResult {
  /** 帯を開きたいという利用者の意思。ページを跨いでも保つ */
  open: boolean;
  /** open && 対象ページがある */
  visible: boolean;
  toggleOpen: () => void;
  close: () => void;
  mode: PsdLayerPanelMode;
  setMode: (mode: PsdLayerPanelMode) => void;
  /** 保存時から反転させたノード id の集合（ページを跨ぐと保存時の状態＝空集合に戻る） */
  flips: ReadonlySet<number>;
  toggle: (id: number) => void;
  /** 元に戻す（反転を空にする） */
  reset: () => void;
  /** 望む反転のうち、合成 API がまだ追従していない id（スピナー対象） */
  pendingIds: ReadonlySet<number>;
  /** 確定済みの合成画像 URL。null なら差し替えない（統合画像のまま） */
  srcOverride: string | null;
  tree: PsdLayerPanelTreeState;
  composite: PsdLayerPanelCompositeState;
}

function toKey(contentId: number, page: number): string {
  return `${contentId}:${page}`;
}

export function usePsdLayerPanel(contentId: number, page: number | null): PsdLayerPanelResult {
  const key = page !== null ? toKey(contentId, page) : null;

  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<PsdLayerPanelMode>('chips');
  const [flipsState, setFlipsState] = useState<FlipsState>(IDLE_FLIPS);

  const visible = open && page !== null;
  const flips = flipsState.key === key ? flipsState.ids : EMPTY_SET;

  const treeEnabled = open && page !== null;
  const treeResult = usePsdLayerTree(contentId, page, treeEnabled);
  // 対象ページが無い間は stamp を渡さない（tree は「閉じても残す」ため、対象喪失後も
  // 前ページの stamp を保持し得る。合成へ誤って持ち越さないためのガード）
  const stamp = page !== null ? (treeResult.tree?.stamp ?? null) : null;
  const compositeResult = usePsdLayerComposite(contentId, page ?? 0, stamp, flips);

  const toggleOpen = useCallback(() => setOpen((prev) => !prev), []);
  const close = useCallback(() => setOpen(false), []);

  const layers = treeResult.tree?.layers;
  const toggle = useCallback(
    (id: number) => {
      if (key === null || !layers) return;
      setFlipsState((prev) => {
        const base = prev.key === key ? prev.ids : EMPTY_SET;
        return { key, ids: toggleFlip(base, id, layers) };
      });
    },
    [key, layers]
  );

  const reset = useCallback(() => {
    if (key === null) return;
    setFlipsState({ key, ids: EMPTY_SET });
  }, [key]);

  const pending = useMemo(
    () => derivePendingIds(flips, compositeResult.applied),
    [flips, compositeResult.applied]
  );

  return {
    open,
    visible,
    toggleOpen,
    close,
    mode,
    setMode,
    flips,
    toggle,
    reset,
    pendingIds: pending,
    srcOverride: compositeResult.src,
    tree: {
      data: treeResult.tree,
      status: treeResult.status,
      error: treeResult.error,
      retry: treeResult.retry
    },
    composite: {
      pending: compositeResult.pending,
      error: compositeResult.error,
      retry: compositeResult.retry
    }
  };
}
