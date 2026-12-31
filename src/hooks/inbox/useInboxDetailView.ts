import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useIsNarrowViewport } from '../useIsNarrowViewport';
import { parseOpenId, resolveInboxDetailView } from '../../utils/collected/inboxDetailView';

interface InboxDetailHistoryState {
  inboxDetail?: boolean;
}

export interface UseInboxDetailViewResult<T, K = number> {
  isNarrow: boolean;
  selectedId: K | null;
  detailOpen: boolean;
  select: (item: T) => void;
  open: (item: T) => void;
  /** 詳細を開いたまま別の行へ移る（SP では ?id を差し替え、履歴は積まない） */
  moveTo: (item: T) => void;
  close: () => void;
}

/**
 * 行のキーと URL パラメータの対応。既定は `/inbox` の `?id=<採録 id>`。
 * **参照を安定させること**（モジュールのトップレベルに置く）。keyOf が毎回変わると行のキーを作り直し続ける
 */
export interface InboxDetailViewOptions<T, K> {
  /** 詳細を開いている行を持たせるクエリ名 */
  param: string;
  /** クエリの値を行のキーとして読む。無い / 形が違えば null */
  parse: (raw: string | null) => K | null;
  keyOf: (item: T) => K;
  serialize: (key: K) => string;
}

const ID_OPTIONS: InboxDetailViewOptions<{ id: number }, number> = {
  param: 'id',
  parse: parseOpenId,
  keyOf: (item) => item.id,
  serialize: (key) => String(key)
};

/**
 * `/inbox` の SP 幅対応（デザイン案 A: マスター→ディテール）の状態を1本にまとめるフック。
 * `/inbox/creators`（クリエイターの一覧 → 案）も options で `?payee=` の文字列キーにして使う。
 *
 * 選択（どの行を見ているか）は React state、詳細を開いているか（SP 限定の意味）は `?id=` に
 * 持たせる。PC は常に一覧+詳細の2ペインで `?id=` を初期選択にだけ使い、読んだら常に剥がす。
 * 判定ロジックは resolveInboxDetailView（純関数）に切り出し、ここは URL / 履歴の配線だけを担う。
 *
 * open() は `?id=` を push（state `{ inboxDetail: true }` 付き）、close() はその state があれば
 * `navigate(-1)`、無ければ（直リンク・リロード）`?id` を replace で外すだけにする。
 * 連打で history 操作が2回走らないよう ref で1回に絞り、`?id` が変わるたびに許可し直す。
 */
export function useInboxDetailView<T extends { id: number }>(
  items: readonly T[],
  listReady: boolean
): UseInboxDetailViewResult<T>;
export function useInboxDetailView<T, K extends string | number>(
  items: readonly T[],
  listReady: boolean,
  options: InboxDetailViewOptions<T, K>
): UseInboxDetailViewResult<T, K>;
export function useInboxDetailView<T, K extends string | number>(
  items: readonly T[],
  listReady: boolean,
  options?: InboxDetailViewOptions<T, K>
): UseInboxDetailViewResult<T, K> {
  const { param, parse, keyOf, serialize } =
    options ?? (ID_OPTIONS as unknown as InboxDetailViewOptions<T, K>);
  const isNarrow = useIsNarrowViewport();
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const openId = parse(searchParams.get(param));

  const keyed = useMemo(() => items.map((item) => ({ id: keyOf(item) })), [items, keyOf]);
  const [selectedId, setSelectedId] = useState<K | null>(null);
  const view = resolveInboxDetailView<K>({
    items: keyed,
    selectedId,
    openId,
    narrow: isNarrow,
    listReady
  });
  // レンダー中の補正（InboxPage の effectiveSelectedId と同じ作法）。一覧の ↑↓ がその場から効く
  if (view.selectedId !== selectedId) {
    setSelectedId(view.selectedId);
  }

  // open/close の連打で history 操作（push/navigate(-1)）が2回走らないようにする1回限りのガード。
  // `?id` の値が変わるたびに次の1回分を許可し直す
  const historyGuardRef = useRef(false);
  useEffect(() => {
    historyGuardRef.current = false;
  }, [openId]);

  // 開いていた詳細の行が消えた／絞り込みで外れた等（stale）は ?id を replace で剥がすだけ。
  // StrictMode で2重に走っても安全なようにここから navigate(-1) は呼ばない
  useEffect(() => {
    if (!view.staleOpenId) return;
    if (!searchParams.has(param)) return;
    setSearchParams(
      (prev) => {
        if (!prev.has(param)) return prev;
        const next = new URLSearchParams(prev);
        next.delete(param);
        return next;
      },
      { replace: true }
    );
  }, [view.staleOpenId, searchParams, setSearchParams, param]);

  const select = useCallback(
    (item: T) => {
      setSelectedId(keyOf(item));
    },
    [setSelectedId, keyOf]
  );

  const open = useCallback(
    (item: T) => {
      const key = keyOf(item);
      setSelectedId(key);
      if (!isNarrow) return; // PC は選択のみ（呼ばれない想定だが安全側）
      if (searchParams.has(param) || historyGuardRef.current) return; // 二度押しで2回積まない
      historyGuardRef.current = true;
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set(param, serialize(key));
          return next;
        },
        { state: { inboxDetail: true } }
      );
    },
    [isNarrow, searchParams, setSearchParams, setSelectedId, keyOf, param, serialize]
  );

  const moveTo = useCallback(
    (item: T) => {
      const key = keyOf(item);
      setSelectedId(key);
      if (!searchParams.has(param)) return;
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.set(param, serialize(key));
          return next;
        },
        // state を引き継がないと、「‹ 一覧」が履歴を戻れなくなる
        { replace: true, state: location.state }
      );
    },
    [searchParams, setSearchParams, setSelectedId, keyOf, param, serialize, location.state]
  );

  const close = useCallback(() => {
    const state = location.state as InboxDetailHistoryState | null;
    if (state?.inboxDetail) {
      if (historyGuardRef.current) return; // 二連打で navigate(-1) を2回走らせない
      historyGuardRef.current = true;
      navigate(-1);
      return;
    }
    // state が無い（直リンク・リロード）入口は戻る履歴が無いので replace で ?id だけ外す
    if (!searchParams.has(param)) return;
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete(param);
        return next;
      },
      { replace: true }
    );
  }, [location.state, navigate, searchParams, setSearchParams, param]);

  return {
    isNarrow,
    selectedId: view.selectedId,
    detailOpen: view.detailOpen,
    select,
    open,
    moveTo,
    close
  };
}
