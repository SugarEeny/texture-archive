import { useEffect, useEffectEvent, useState } from 'react';

/**
 * 一覧の末尾の目印が画面（の少し手前）に入ったら onLoadMore を呼ぶ（無限スクロール）。
 * 戻り値は目印の要素に付ける callback ref。
 *
 * `watchKey` は「続きを足した」ことを知らせる値（読み込み済みの件数など）。続きを足した後も
 * 目印が見えたままだと IntersectionObserver は再通知しないので、変わったら観測し直して
 * もう一度判定させる。
 */
export function useLoadMoreSentinel(
  onLoadMore: () => void,
  enabled: boolean,
  watchKey?: unknown
): (el: Element | null) => void {
  const [el, setEl] = useState<Element | null>(null);
  const handleIntersect = useEffectEvent(onLoadMore);

  useEffect(() => {
    if (!enabled || !el) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) handleIntersect();
      },
      { rootMargin: '200px 0px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [el, enabled, watchKey]);

  return setEl;
}
