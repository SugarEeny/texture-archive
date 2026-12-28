/**
 * 責務: ContentList のスクロール位置復元（sessionStorage の grid-state）と、
 *       それに連動するカードのバリアント表示位置（cardVariantStore）の破棄判定を担う。
 * 利用元: ContentList のみ
 * 依存: react-router-dom（useNavigationType）/ cardVariantStore / sessionStorage
 * 注意: 復元は navigationType が POP（ブラウザ戻る／ビューアーの navigate(-1) クローズ）かつ
 *       list が非空（キャッシュ由来）のときだけ行う。サイドバー遷移や作品追加後の PUSH/REPLACE、
 *       リロード相当（キャッシュ無しで list 空）では先頭表示にする。
 */
import { useCallback, useEffect, useRef } from 'react';
import type { GridStateSnapshot } from 'react-virtuoso';
import { useNavigationType } from 'react-router-dom';
import { clearCardVariantMemberIds } from '../utils/cardVariantStore';

// sessionStorage の内容は外部要因（手動編集・旧バージョンの形式）で壊れている可能性があるため安全に読む
function readSavedGridState(storageKey: string): GridStateSnapshot | null {
  const raw = sessionStorage.getItem(`grid-state:${storageKey}`);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as GridStateSnapshot;
  } catch {
    return null;
  }
}

export function useContentListScrollState(
  storageKey: string | undefined,
  listLength: number,
  scrollContainerRef: React.RefObject<HTMLElement | null>
) {
  // マウント時のみ読み込む。list が空（キャッシュなし＝リフレッシュ等）の場合は復元しない
  // （アイテムが無いと正確な位置復元ができないため、既存のガード方針を踏襲）。
  // 加えて navigationType が POP（ブラウザ戻る／ビューアーの navigate(-1) クローズ）の
  // 時だけ復元する。サイドバー遷移や作品追加後の PUSH/REPLACE では「作品を開いて戻った」
  // わけではないため先頭表示にする。
  const navigationType = useNavigationType();
  const canRestoreState = navigationType === 'POP' && listLength > 0 && !!storageKey;

  // カードのバリアント表示位置もスクロール位置と同じ条件で扱う。復元されない状況
  // （PUSH/REPLACE の遷移・リロードでキャッシュが消えて list が空）では、先頭表示に戻るのに
  // バリアントだけ残る不整合を避けるため破棄する。子（カード）がストアを読むより先に実行する
  // 必要があるため、effect（子→親の順で走るので間に合わない）ではなくレンダー中に一度だけ行う
  const variantClearedRef = useRef<boolean | null>(null);
  if (variantClearedRef.current == null) {
    variantClearedRef.current = true;
    if (!canRestoreState) clearCardVariantMemberIds();
  }

  const savedStateRef = useRef<GridStateSnapshot | null>(
    canRestoreState && storageKey ? readSavedGridState(storageKey) : null
  );

  // 最新のスナップショット（scrollTop 含む）を追跡
  const latestStateRef = useRef<GridStateSnapshot | null>(null);
  // scrollTop 適用は初回の readyStateChanged 時に一度だけ行う
  const restoredRef = useRef(false);

  // アンマウント時に保存
  useEffect(() => {
    if (!storageKey) return;
    return () => {
      if (latestStateRef.current) {
        sessionStorage.setItem(`grid-state:${storageKey}`, JSON.stringify(latestStateRef.current));
      }
    };
  }, [storageKey]);

  const onStateChanged = useCallback((state: GridStateSnapshot) => {
    latestStateRef.current = state;
  }, []);

  // customScrollParent（自前所有の #main-scroll-container）へは Virtuoso の
  // 自動スクロールが不発になることがあるため、自分で scrollTop を直接適用する
  const applyRestoredScrollTopIfNeeded = useCallback(() => {
    if (!restoredRef.current && savedStateRef.current && scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = savedStateRef.current.scrollTop;
      restoredRef.current = true;
    }
  }, [scrollContainerRef]);

  // Virtuoso が初期化時のみ参照する prop に保存済み状態を渡す意図的パターン（render 中に ref を読む）
  /* eslint-disable react-hooks/refs */
  return {
    restoreStateFrom: savedStateRef.current,
    onStateChanged,
    applyRestoredScrollTopIfNeeded
  };
  /* eslint-enable react-hooks/refs */
}
