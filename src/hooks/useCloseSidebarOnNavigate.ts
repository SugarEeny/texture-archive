import { useEffect } from 'react';

/**
 * narrow（スマホ）モードで移動したらサイドメニューを閉じる。
 *
 * 判定に使うのは pathname だけでなくクエリも含めた文字列。カスタムビューの切り替えは
 * `/contents?view=…` の**クエリだけ**が変わるため、pathname だけを見ているとビューを選んでも
 * サイドバーが開いたまま残ってしまう。
 * desktop（wide）では何もしない（サイドバーは開いたまま）。
 *
 * @param location  現在の位置（`location.pathname + location.search`）
 * @param isNarrow  narrow モードか（window.innerWidth < 1024）
 * @param close     サイドバーを閉じる setter（useState の setter を想定し、安定参照であること）
 */
export function useCloseSidebarOnNavigate(
  location: string,
  isNarrow: boolean,
  close: () => void
): void {
  useEffect(() => {
    if (isNarrow) close();
  }, [location, isNarrow, close]);
}
