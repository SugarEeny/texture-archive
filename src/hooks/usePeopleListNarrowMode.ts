import { useState, useEffect } from 'react';

const NARROW_THRESHOLD = 640;

/**
 * クリエイター / パブリッシャー一覧のコンテナ幅を監視し、640px未満（スマホ相当）かどうかを返す。
 * リスト表示をカード表示へフォールバックする判定に使う（PeopleCollection.tsx）。
 * useResponsiveLayout.ts と同型。テストは持たず、消費側で vi.mock する運用
 * （AddContentShell.test.tsx の useResponsiveLayout モック参照）。
 */
export function usePeopleListNarrowMode() {
  const [containerEl, setContainerEl] = useState<HTMLDivElement | null>(null);
  const [isNarrow, setIsNarrow] = useState(false);

  useEffect(() => {
    if (!containerEl) return;
    const observer = new ResizeObserver(([entry]) => {
      setIsNarrow(entry.contentRect.width < NARROW_THRESHOLD);
    });
    observer.observe(containerEl);
    return () => observer.disconnect();
  }, [containerEl]);

  return { containerRef: setContainerEl, isNarrow };
}
