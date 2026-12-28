/**
 * 責務: クリエイター / パブリッシャー / シリーズ一覧（PeopleCollection）のスクロール位置の
 *       復元と保存、および表示形式（カード⇄リスト）切替をまたいだ「だいたいの位置」のアンカー保持。
 * 利用元: PeopleCollection のみ
 * 依存: react-router-dom（useNavigationType）/ sessionStorage / requestAnimationFrame
 * 注意:
 * - 復元は navigationType が POP のときだけ行う。POP にはブラウザ「戻る」だけでなく
 *   リロードも含まれる（意図的。作品一覧 /contents は list 非空ガードによりリロードでは
 *   復元しないが、people 一覧はキャッシュを持たず必ず再フェッチするためそのガードは置かない）。
 * - スナップショットにはアイテム寸法が含まれるため、保存キーには必ず表示形式を含める。
 * - 絞り込み中 / ソート中はページ側が storageKey に undefined を渡し、保存も復元も止める
 *   （復元が起きるのは常にマウント直後＝検索が空・ソートが既定の状態に限られるため）。
 * - scrollTop の書き込みは「一度きり」では足りない。iOS PWA の端スワイプ戻りでは、生成直後 /
 *   非可視の要素への書き込みが黙って無視されたり 0 にクランプされたりする（/contents が無事
 *   なのは書き込み先が常設・常時可視の #main-scroll-container だから）。書いた値を読み戻して
 *   検証し、効くまで rAF で粘る。併せて index も逆算して initialTopMostItemIndex に載せ、
 *   ピクセル書き込みが最後まで効かなくても先頭には飛ばないようにする。
 */
import { useCallback, useEffect, useMemo, useRef } from 'react';
import type { GridStateSnapshot, ListRange } from 'react-virtuoso';
import { useNavigationType } from 'react-router-dom';

/** 復元書き込みのリトライ上限フレーム数（60fps で約 0.7 秒） */
const RESTORE_MAX_FRAMES = 40;

/**
 * 「無修正のまま」このフレーム数続いたら復元完了とみなす。1 回書けて終わりにできないのは、
 * Virtuoso 自身が initialTopMostItemIndex への初期スクロールを後から実行し、こちらの
 * 書き込みを行頭へ上書きしてしまうため（実測で 2400px → 2220px にずれた）
 */
const RESTORE_STABLE_FRAMES = 5;

/** 書き込んだ scrollTop が「効いた」とみなす許容誤差（サブピクセル差を吸収） */
const RESTORE_TOLERANCE_PX = 1;

/** リトライ中にこれらが来たらユーザー操作とみなして復元を諦める */
const USER_SCROLL_EVENTS = ['touchstart', 'wheel', 'pointerdown'] as const;

// sessionStorage の内容は外部要因（手動編集・旧バージョンの形式）で壊れている可能性があるため安全に読む
function readSavedGridState(fullKey: string): GridStateSnapshot | null {
  const raw = sessionStorage.getItem(fullKey);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as GridStateSnapshot;
  } catch {
    return null;
  }
}

/**
 * スナップショットから「先頭に見えていた item の index」を逆算する。
 * 寸法が未計測（0）のスナップショットもあり得るため、割れない場合は 0（先頭）へフォールバックする。
 */
export function gridSnapshotToItemIndex(snapshot: GridStateSnapshot): number {
  const columnPitch = snapshot.item.width + snapshot.gap.column;
  const rowPitch = snapshot.item.height + snapshot.gap.row;
  if (columnPitch <= 0 || rowPitch <= 0 || snapshot.viewport.width <= 0) return 0;

  const perRow = Math.max(
    1,
    Math.floor((snapshot.viewport.width + snapshot.gap.column) / columnPitch)
  );
  const row = Math.floor(Math.max(0, snapshot.scrollTop) / rowPitch);
  const index = row * perRow;
  return Number.isFinite(index) && index > 0 ? index : 0;
}

/**
 * いま実際に狙うべき scrollTop。保存値が現在の最大スクロール量を超える場合（件数が減った等）は
 * クランプ後の値を目標にすることで、絶対に届かない値を追ってリトライし続けるのを防ぐ。
 * jsdom のようにレイアウトを持たない環境では scrollHeight が 0 になるためクランプしない。
 */
function resolveTargetScrollTop(scroller: HTMLElement, savedScrollTop: number): number {
  const maxScroll = scroller.scrollHeight - scroller.clientHeight;
  return maxScroll > 0 ? Math.min(savedScrollTop, maxScroll) : savedScrollTop;
}

export function usePeopleListScrollState(
  storageKey: string | undefined,
  effectiveMode: 'card' | 'list'
) {
  const navigationType = useNavigationType();
  const fullKey = storageKey ? `grid-state:${storageKey}:${effectiveMode}` : null;

  // 読み取りをマウント時固定にせず fullKey で memo するのが要点。usePeopleListNarrowMode の
  // isNarrow は初回レンダー後に確定するため、初回固定で読むと狭い画面でキーがずれる
  const savedState = useMemo(
    () => (navigationType === 'POP' && fullKey ? readSavedGridState(fullKey) : null),
    [navigationType, fullKey]
  );

  // 最新のスナップショット。表示形式切替の直後に古いモードの値を新しいキーへ書かないよう、
  // 取得時点のキーも一緒に持つ
  const latestRef = useRef<{ key: string; state: GridStateSnapshot } | null>(null);
  const restoredRef = useRef(false);
  // null = まだ一度も描画範囲が報告されていない（＝保存済みスナップショットの逆算値を使う）
  const anchorIndexRef = useRef<number | null>(null);
  // 保留中のリトライを止めるための後始末。アンマウント時と復元確定時に呼ぶ
  const cancelRestoreRef = useRef<(() => void) | null>(null);

  const onStateChanged = useCallback(
    (state: GridStateSnapshot) => {
      if (fullKey) latestRef.current = { key: fullKey, state };
    },
    [fullKey]
  );

  // アンマウント時（SPA 遷移）に加えて pagehide でも保存する。React のクリーンアップは
  // リロードやタブクローズでは走らないため、これが無いとリロード復元が成立しない
  useEffect(() => {
    if (!fullKey) return;
    const persist = () => {
      const latest = latestRef.current;
      if (latest?.key === fullKey) sessionStorage.setItem(fullKey, JSON.stringify(latest.state));
    };
    window.addEventListener('pagehide', persist);
    return () => {
      window.removeEventListener('pagehide', persist);
      persist();
    };
  }, [fullKey]);

  // アンマウント後にリトライが生き残らないようにする
  useEffect(() => () => cancelRestoreRef.current?.(), []);

  /**
   * 保存済み scrollTop をスクロール要素へ直接書き込む（復元が確定するまで rAF で再試行）。
   * restoreStateFrom だけでは位置が戻らない — rangeChanged を渡す都合で
   * initialTopMostItemIndex に数値を明示せざるを得ず（undefined だと Virtuoso 内部で例外）、
   * そちらが優先されるため。ContentList.tsx も同じ理由で自前適用している。
   * 復元が確定すると以後 restoreStateFrom は null になる（表示形式の切替で作り直された
   * Virtuoso に古いスナップショットを再適用しないため）。
   */
  const applyRestoredScrollTop = useCallback(
    (scroller: HTMLElement | null) => {
      if (restoredRef.current || cancelRestoreRef.current) return;
      // Virtuoso は初回の readyStateChanged の時点ではまだ scrollerRef を渡していないことがある。
      // ここで復元済みにしてしまうと二度と適用できないため、要素が来るまでは印を付けない
      if (!scroller) return;
      if (!savedState) {
        restoredRef.current = true;
        return;
      }

      let rafId = 0;
      let frames = 0;
      let stableFrames = 0;
      const finish = () => {
        restoredRef.current = true;
        cancelAnimationFrame(rafId);
        for (const type of USER_SCROLL_EVENTS) scroller.removeEventListener(type, finish);
        cancelRestoreRef.current = null;
      };
      const step = () => {
        const target = resolveTargetScrollTop(scroller, savedState.scrollTop);
        if (Math.abs(scroller.scrollTop - target) <= RESTORE_TOLERANCE_PX) {
          stableFrames++;
        } else {
          scroller.scrollTop = target;
          stableFrames = 0;
        }
        if (stableFrames >= RESTORE_STABLE_FRAMES || ++frames >= RESTORE_MAX_FRAMES) {
          finish();
          return;
        }
        rafId = requestAnimationFrame(step);
      };

      for (const type of USER_SCROLL_EVENTS) {
        scroller.addEventListener(type, finish, { passive: true });
      }
      cancelRestoreRef.current = finish;
      step();
    },
    [savedState]
  );

  const onRangeChanged = useCallback((range: ListRange) => {
    anchorIndexRef.current = range.startIndex;
  }, []);

  // Virtuoso が初期化時のみ参照する prop に渡す意図的パターン（render 中に ref を読む）
  return {
    restoreStateFrom: restoredRef.current ? null : savedState,
    initialTopMostItemIndex:
      anchorIndexRef.current ?? (savedState ? gridSnapshotToItemIndex(savedState) : 0),
    onStateChanged,
    onRangeChanged,
    applyRestoredScrollTop
  };
}
