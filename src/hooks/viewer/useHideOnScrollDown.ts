/**
 * 責務: スクロール容器の「下へスクロールで隠し、上へスクロールで出す」可視状態を返す。
 * 利用元: ArticleViewerBody（ArticleTopBar の hidden 切替）
 * 依存: スクロール容器の scrollTop / scrollHeight / clientHeight（scroll イベント）
 * 注意: scrollTop は 0..(scrollHeight - clientHeight) にクランプして比較する
 *       （iOS のバウンスで末尾から跳ね返る動きを上スクロールと数えない）。
 *       基準位置は「切り替えた時」と「現在の向きに進んだ時」に更新し、折り返しだけ threshold を要求する。
 *       state は値が変わる時だけ更新（scroll ごとに setState しない）。passive リスナー。
 *       forceVisible 中は常に visible を返す（内部状態は追従を続ける）。
 */
import { useEffect, useRef, useState, type RefObject } from 'react';

interface Options {
  /** この位置以下では常に visible（px）。既定 80 */
  revealTop?: number;
  /** 向きの切り替えに要る移動量（px）。既定 8 */
  threshold?: number;
  /** true の間は常に visible */
  forceVisible?: boolean;
  /** current が true の間はスクロールを見ても状態を変えない（位置復元の書き込みで点滅させない） */
  suspendRef?: { current: boolean };
}

export function useHideOnScrollDown(
  scrollRef: RefObject<HTMLElement | null>,
  { revealTop = 80, threshold = 8, forceVisible = false, suspendRef }: Options = {}
): boolean {
  const [visible, setVisible] = useState(true);
  const visibleRef = useRef(true);
  const anchorRef = useRef(0);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    anchorRef.current = Math.max(0, el.scrollTop);

    const update = (next: boolean) => {
      if (visibleRef.current === next) return;
      visibleRef.current = next;
      setVisible(next);
    };

    const onScroll = () => {
      const max = Math.max(0, el.scrollHeight - el.clientHeight);
      const y = Math.min(Math.max(el.scrollTop, 0), max);
      if (suspendRef?.current) {
        anchorRef.current = y;
        return;
      }
      if (y <= revealTop) {
        anchorRef.current = y;
        update(true);
        return;
      }
      const delta = y - anchorRef.current;
      if (delta > threshold) {
        anchorRef.current = y;
        update(false);
      } else if (delta < -threshold) {
        anchorRef.current = y;
        update(true);
      } else if (delta > 0 && !visibleRef.current) {
        // 隠れている間の下方向は基準を追従させ、折り返しの判定を最下点から行う
        anchorRef.current = y;
      } else if (delta < 0 && visibleRef.current) {
        anchorRef.current = y;
      }
    };

    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, [scrollRef, revealTop, threshold, suspendRef]);

  return forceVisible || visible;
}
