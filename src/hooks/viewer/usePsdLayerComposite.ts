/**
 * 責務: 反転集合（保存時から表示状態を切り替えたレイヤー id の集合）から合成画像を読み込み、
 *       確定した URL と反映済みの反転集合を返す
 * 利用元: usePsdLayerPanel（手順16-3予定）
 * 依存: api.getPsdLayerCompositeUrl / api.describePageLoadFailure（services/api 経由）/
 *       encodeLayerFlips（types/psdLayers。反転集合を比較可能な鍵文字列にする）/
 *       isAbortError（utils/abortError.ts）
 * 注意:
 *   - **反転が空なら要求を出さない**（`getPsdLayerCompositeUrl` は空集合を渡すと
 *     throw する契約 — コメント「空集合は呼ばない（統合画像を使う）」）。この場合は
 *     `src: null` を同期的に返し、呼び出し側は統合画像（通常のページ画像）を使う
 *   - **鍵（`contentId:page:stamp`）が変わったら確定値を空へ戻す。effect による
 *     命令的なリセットではなく、`confirmed.key` と現在の鍵を比較して導出する**
 *     （`usePsdPageReveal.ts` の「鍵不一致は空集合を導出」と同じ形）。ページ/stamp が
 *     変わったのに前ページの合成画像を出し続けると誤って見えるため
 *   - **反転（flips）だけが変わったとき（鍵は同じ）は、直前に確定した画像・反転集合を
 *     出し続ける**（`confirmed` は「鍵」だけで導出し「反転」では導出しない）。新しい
 *     反転の読み込み中に画面が一瞬空になるのを防ぐ
 *   - 150ms デバウンス後に `new Image()` を作り `decode()` を待つ。各試行に単調増加の
 *     `tokenRef` を発行し、デバウンス開始時点で確定する（＝待ち時間中に反転が変わっても
 *     その時点で古い試行は無効化される）。`decode()` / 失敗理由取得の `.then` はいずれも
 *     `tokenRef` が一致する場合だけ state に反映する（「前の Image を捨てる。後から load
 *     しても反映しない」を満たす）
 *   - 失敗理由は `<img onerror>` に情報が無いため `describePageLoadFailure` で同じ URL を
 *     取り直して求める（`usePageLoadError.ts` と同じ設計）。`retry()` はデバウンスを待たず
 *     直ちに同じ反転で読み込み直す
 *   - 既に同じ鍵・同じ反転を pending/error 済みなら、無関係な再レンダーで重複して
 *     スケジュールし直さない（`status !== 'idle'` で判定）
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../../services/api';
import { encodeLayerFlips } from '../../types/psdLayers';
import { isAbortError } from '../../utils/abortError';

const DEBOUNCE_MS = 150;
const FALLBACK_MESSAGE = '合成画像の取得に失敗しました';

export interface PsdLayerCompositeResult {
  /** 確定済みの合成画像 URL。null なら統合画像（通常のページ画像）を使う */
  src: string | null;
  /** src に対応する、確定済みの反転集合 */
  applied: ReadonlySet<number>;
  pending: boolean;
  error: string | null;
  retry: () => void;
}

const EMPTY_SET: ReadonlySet<number> = new Set();

type AttemptStatus = 'idle' | 'pending' | 'error';

interface ConfirmedState {
  key: string | null;
  src: string | null;
  applied: ReadonlySet<number>;
}
const IDLE_CONFIRMED: ConfirmedState = { key: null, src: null, applied: EMPTY_SET };

interface AttemptState {
  key: string | null;
  flipsKey: string;
  status: AttemptStatus;
  error: string | null;
}
const IDLE_ATTEMPT: AttemptState = { key: null, flipsKey: '', status: 'idle', error: null };

function toKey(contentId: number, page: number, stamp: string): string {
  return `${contentId}:${page}:${stamp}`;
}

export function usePsdLayerComposite(
  contentId: number,
  page: number,
  stamp: string | null,
  flips: ReadonlySet<number>
): PsdLayerCompositeResult {
  const key = stamp !== null ? toKey(contentId, page, stamp) : null;
  const flipsKey = key !== null && flips.size > 0 ? encodeLayerFlips(flips) : '';

  const [confirmed, setConfirmed] = useState<ConfirmedState>(IDLE_CONFIRMED);
  const [attempt, setAttempt] = useState<AttemptState>(IDLE_ATTEMPT);

  // effect から常に最新を読むための同期ミラー（ViewerBody の flowRef と同じ形）
  const attemptRef = useRef(attempt);
  attemptRef.current = attempt;
  const flipsRef = useRef(flips);
  flipsRef.current = flips;
  const tokenRef = useRef(0);
  const controllerRef = useRef<AbortController | null>(null);

  const runLoad = useCallback(
    (
      token: number,
      loadKey: string,
      id: number,
      n: number,
      stampValue: string,
      flipsKeyValue: string,
      flipsValue: ReadonlySet<number>
    ) => {
      controllerRef.current?.abort();
      const controller = new AbortController();
      controllerRef.current = controller;
      setAttempt({ key: loadKey, flipsKey: flipsKeyValue, status: 'pending', error: null });

      const url = api.getPsdLayerCompositeUrl(id, n, stampValue, flipsValue);
      const img = new Image();
      img.src = url;
      img
        .decode()
        .then(() => {
          if (tokenRef.current !== token) return; // 捨てられた試行（後から decode しても反映しない）
          setConfirmed({ key: loadKey, src: url, applied: flipsValue });
          setAttempt({ key: loadKey, flipsKey: flipsKeyValue, status: 'idle', error: null });
        })
        .catch(() => {
          if (tokenRef.current !== token) return;
          api
            .describePageLoadFailure(url, controller.signal)
            .then((message) => {
              if (tokenRef.current !== token) return;
              setAttempt({
                key: loadKey,
                flipsKey: flipsKeyValue,
                status: 'error',
                error: message
              });
            })
            .catch((err: unknown) => {
              if (tokenRef.current !== token || isAbortError(err)) return;
              setAttempt({
                key: loadKey,
                flipsKey: flipsKeyValue,
                status: 'error',
                error: FALLBACK_MESSAGE
              });
            });
        });
    },
    []
  );

  useEffect(() => {
    if (key === null || stamp === null || flipsKey === '') return;
    if (
      attemptRef.current.key === key &&
      attemptRef.current.flipsKey === flipsKey &&
      attemptRef.current.status !== 'idle'
    ) {
      // 既にこの鍵・この反転を処理中/エラー確定済み → 取り直さない（retry() は明示操作）
      return;
    }

    // デバウンス開始時点で試行を確定する（待ち時間中に反転が変わっても、この token は無効化される）
    const token = ++tokenRef.current;
    const timer = setTimeout(() => {
      runLoad(token, key, contentId, page, stamp, flipsKey, flipsRef.current);
    }, DEBOUNCE_MS);

    return () => {
      clearTimeout(timer);
      controllerRef.current?.abort();
    };
  }, [key, stamp, flipsKey, contentId, page, runLoad]);

  const retry = useCallback(() => {
    if (key === null || stamp === null || flipsKey === '') return;
    const token = ++tokenRef.current;
    runLoad(token, key, contentId, page, stamp, flipsKey, flipsRef.current);
  }, [key, stamp, flipsKey, contentId, page, runLoad]);

  if (flipsKey === '') {
    return { src: null, applied: EMPTY_SET, pending: false, error: null, retry };
  }

  const confirmedForKey = confirmed.key === key ? confirmed : IDLE_CONFIRMED;
  const attemptForCurrent =
    attempt.key === key && attempt.flipsKey === flipsKey ? attempt : IDLE_ATTEMPT;

  return {
    src: confirmedForKey.src,
    applied: confirmedForKey.applied,
    pending: attemptForCurrent.status === 'pending',
    error: attemptForCurrent.status === 'error' ? attemptForCurrent.error : null,
    retry
  };
}
