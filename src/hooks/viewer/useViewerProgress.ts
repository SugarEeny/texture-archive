/**
 * pageNumber の変化を 1 秒デバウンスで PUT /api/contents/:id/progress に保存し、キャッシュを無効化するフック。
 *
 * 利用元: useViewerOrchestrator（画像）/ useDocumentProgress（文章）
 * 依存: api.putProgress / invalidateCache / bookmarkListProgressSuppression
 *
 * 注意:
 *   - **isFinished に渡してよいのは `true` か `undefined` だけ**。`false` を渡すと
 *     サーバ（routes/contents/progress.ts）が `isFinished !== undefined` を見て素直に書き込むため、
 *     完読済みの作品を読み返した瞬間に読了フラグが消える（useDocumentProgress と同じ契約）
 *   - 連続再生中で「視聴位置を保存しない」設定なら、保存の直前で PUT を捨てる（isProgressWriteSuppressed）
 *   - マウント直後 (pageNumber === 初期値) は PUT しない
 *   - **アンマウント／ページ離脱（pagehide・visibilitychange:hidden）時は、保留中（デバウンス
 *     未発火）の変化があれば即フラッシュする**。速いページ送りで最後の送りから 1 秒以内に閉じても
 *     直近位置を失わない（続きから再開が数ページ手前へずれる不具合の対策）。
 *   - dirtyRef で「dep 変化ごとの cleanup（＝デバウンス継続）」と「真の離脱（アンマウント）」を
 *     区別し、離脱専用 effect（依存 []）でのみフラッシュする。ページ送りごとの cleanup で
 *     フラッシュするとデバウンス自体が無効化するため。
 */
import { useEffect, useRef } from 'react';
import { api } from '../../services/api';
import { invalidateCache } from '../useContentsCache';
import { isProgressWriteSuppressed } from '../../utils/bookmarkListProgressSuppression';

const DEBOUNCE_MS = 1000;

export function useViewerProgress(id: number, pageNumber: number, isFinished?: boolean) {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isFirstRender = useRef(true);
  // 最新の保存対象と、まだ PUT していない変化があるか（離脱時フラッシュの判定に使う）
  const latestRef = useRef({ id, pageNumber, isFinished });
  latestRef.current = { id, pageNumber, isFinished };
  const dirtyRef = useRef(false);

  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    dirtyRef.current = true;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      dirtyRef.current = false;
      if (isProgressWriteSuppressed()) return;
      api
        .putProgress(id, pageNumber, isFinished)
        .then(() => {
          invalidateCache();
        })
        .catch(() => {});
    }, DEBOUNCE_MS);
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [id, pageNumber, isFinished]);

  // 離脱時フラッシュ（アンマウント / pagehide / visibilitychange:hidden）。依存 [] で真の離脱のみ拾う
  useEffect(() => {
    const flush = () => {
      if (!dirtyRef.current) return;
      dirtyRef.current = false;
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      if (isProgressWriteSuppressed()) return;
      const cur = latestRef.current;
      api
        .putProgress(cur.id, cur.pageNumber, cur.isFinished)
        .then(() => {
          invalidateCache();
        })
        .catch(() => {});
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', flush);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, []);
}
