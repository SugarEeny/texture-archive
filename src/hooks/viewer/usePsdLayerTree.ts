/**
 * 責務: psd ページのレイヤーの木（`GET .../page/:n/layers`）を取得する。合成（16-2予定）が
 *       使う `stamp` もここで得る
 * 利用元: usePsdLayerPanel（手順16-3予定）
 * 依存: api.getPsdLayers（services/api 経由）/ isAbortError（utils/abortError.ts）
 * 注意:
 *   - `enabled` が false の間は取得しない。対象ページ（`page`）に **400ms 留まってから**取る
 *     （ページ送りで通り過ぎるだけのページまで毎回抽出させない。`useDelayedFlag` と同じ
 *     「継続 N ms」の考え方だが、こちらは delay 後に副作用（fetch）を起こす必要があるため
 *     専用の setTimeout で組む）
 *   - 鍵（`contentId:page`）が変わったら（＝対象ページが変わったら）進行中の要求を
 *     AbortController で中断し、前ページの木を出し続けない（idle にリセットしてから
 *     新しい鍵で 400ms 待ち直す）
 *   - 鍵一致の結果だけを反映する: 各要求に単調増加の `requestId` を振り、応答が返ってきた
 *     時点で「最新の要求か」を照合する（`usePageLoadError.ts` の `cancelled` クロージャと
 *     同じ役割。こちらは同一鍵への再要求（`retry`）も区別する必要があるため id 方式にした）
 *   - **`enabled` が false になっても（帯を閉じても）取得済みの木は消さない**（合成が
 *     `stamp` を必要とするため）。鍵が同じ間は既に ready/error/loading のときは
 *     取り直さない（再度 open しても無駄な再抽出をしない）。エラーからの再試行は
 *     `retry()` の明示呼び出しでのみ行う（自動リトライはしない）
 *   - `retry()` はデバウンスを待たずに即座に取り直す（ユーザーの明示操作のため）
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../services/api';
import { isAbortError } from '../../utils/abortError';
import type { PsdPageLayersResponse } from '../../types/psdLayers';

const STAY_MS = 400;
const FALLBACK_MESSAGE = 'レイヤーの取得に失敗しました';

export type PsdLayerTreeStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface PsdLayerTreeResult {
  tree: PsdPageLayersResponse | null;
  status: PsdLayerTreeStatus;
  error: string | null;
  retry: () => void;
}

interface TreeState {
  key: string | null;
  tree: PsdPageLayersResponse | null;
  status: PsdLayerTreeStatus;
  error: string | null;
}

const IDLE_STATE: TreeState = { key: null, tree: null, status: 'idle', error: null };

function toKey(contentId: number, page: number): string {
  return `${contentId}:${page}`;
}

export function usePsdLayerTree(
  contentId: number,
  page: number | null,
  enabled: boolean
): PsdLayerTreeResult {
  const [state, setState] = useState<TreeState>(IDLE_STATE);
  // 効果（effect）から常に最新の state を読むための同期ミラー（ViewerBody の flowRef と同じ形）
  const stateRef = useRef(state);
  stateRef.current = state;
  const requestIdRef = useRef(0);
  const controllerRef = useRef<AbortController | null>(null);

  const runFetch = useCallback((key: string, id: number, n: number) => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    const requestId = ++requestIdRef.current;
    setState({ key, tree: null, status: 'loading', error: null });

    api
      .getPsdLayers(id, n, controller.signal)
      .then((tree) => {
        if (requestIdRef.current !== requestId) return; // 追い越された（鍵違いの結果は反映しない）
        setState({ key, tree, status: 'ready', error: null });
      })
      .catch((err: unknown) => {
        if (requestIdRef.current !== requestId || isAbortError(err)) return;
        const message = err instanceof Error ? err.message : FALLBACK_MESSAGE;
        setState({ key, tree: null, status: 'error', error: message });
      });
  }, []);

  useEffect(() => {
    if (!enabled || page === null) return;
    const key = toKey(contentId, page);

    if (stateRef.current.key !== key) {
      // 対象ページが変わった → 前ページの木を出し続けない
      setState({ key, tree: null, status: 'idle', error: null });
    } else if (stateRef.current.status !== 'idle') {
      // 同じ鍵で既に結果がある（ready/error）か取得中 → 取り直さない（再試行は retry() で明示的に行う）
      return;
    }

    const timer = setTimeout(() => runFetch(key, contentId, page), STAY_MS);
    return () => {
      clearTimeout(timer);
      controllerRef.current?.abort();
    };
  }, [enabled, contentId, page, runFetch]);

  const retry = useCallback(() => {
    if (page === null) return;
    runFetch(toKey(contentId, page), contentId, page);
  }, [contentId, page, runFetch]);

  return { tree: state.tree, status: state.status, error: state.error, retry };
}
