import { useState, useEffect } from 'react';

const NARROW_THRESHOLD = 700;

/**
 * コンテナ幅に基づいて narrow モード (幅 < 700px) を検出し、
 * narrow 時のみ有効になる preview (BottomSheet) の開閉状態を管理する。
 */
export function useResponsiveLayout() {
  const [containerEl, setContainerEl] = useState<HTMLDivElement | null>(null);
  const [isNarrowMode, setIsNarrowMode] = useState(false);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);

  useEffect(() => {
    if (!containerEl) return;
    const observer = new ResizeObserver(([entry]) => {
      const narrow = entry.contentRect.width < NARROW_THRESHOLD;
      setIsNarrowMode(narrow);
      if (!narrow) setIsPreviewOpen(false);
    });
    observer.observe(containerEl);
    return () => observer.disconnect();
  }, [containerEl]);

  return { containerEl, setContainerEl, isNarrowMode, isPreviewOpen, setIsPreviewOpen };
}
