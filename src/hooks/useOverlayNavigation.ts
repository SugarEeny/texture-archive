import { useState, useEffect, useEffectEvent } from 'react';
import { isImeKeyEvent } from '../utils/imeGuard';
import type { SearchSuggestions } from '../services/api';

type ContentItem = SearchSuggestions['contents'][number];
type PublisherItem = SearchSuggestions['publishers'][number];
type CreatorItem = SearchSuggestions['creators'][number];
type SeriesItem = SearchSuggestions['series'][number];

interface Options {
  suggestions: SearchSuggestions;
  showOverlay: boolean;
  onContentClick: (item: ContentItem) => void;
  onPublisherClick: (item: PublisherItem) => void;
  onCreatorClick: (item: CreatorItem) => void;
  onSeriesClick: (item: SeriesItem) => void;
  onClose: () => void;
  contentColumns?: number;
}

export function useOverlayNavigation({
  suggestions,
  showOverlay,
  onContentClick,
  onPublisherClick,
  onCreatorClick,
  onSeriesClick,
  onClose,
  contentColumns = 2
}: Options): { activeIndex: number } {
  const [activeIndex, setActiveIndex] = useState(-1);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 候補変更時の activeIndex リセット
    setActiveIndex(-1);
  }, [showOverlay, suggestions]);

  // 候補の並び順は contents → publishers → creators → series（オーバーレイの表示順と一致させる）
  const { contents, publishers, creators, series } = suggestions;
  const cc = contents.length;
  const totalCount = cc + publishers.length + creators.length + series.length;

  // useEffectEvent により最新の state/props を参照しつつ、購読 effect の再実行を防ぐ
  const onKeyDown = useEffectEvent((e: KeyboardEvent) => {
    if (!showOverlay) return;
    // 変換中の ↑↓ は IME の候補選択、確定 Enter は入力欄への確定操作。
    // ここで消費すると候補ハイライトが動き Enter の意味が変わってしまう
    if (isImeKeyEvent(e)) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => {
        if (prev === -1) return 0;
        if (prev < cc) {
          const next = prev + contentColumns;
          if (next < cc) return next;
          if (cc < totalCount) return cc;
          return prev;
        }
        return Math.min(prev + 1, totalCount - 1);
      });
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => {
        if (prev === -1) return -1;
        if (prev < cc) {
          const prevRow = prev - contentColumns;
          return prevRow >= 0 ? prevRow : -1;
        }
        return Math.max(prev - 1, -1);
      });
    } else if (e.key === 'ArrowRight') {
      if (activeIndex >= 0 && activeIndex < cc) {
        e.preventDefault();
        const next = activeIndex + 1;
        if (
          next < cc &&
          Math.floor(next / contentColumns) === Math.floor(activeIndex / contentColumns)
        ) {
          setActiveIndex(next);
        }
      }
    } else if (e.key === 'ArrowLeft') {
      if (activeIndex > 0 && activeIndex < cc) {
        e.preventDefault();
        const prev = activeIndex - 1;
        if (Math.floor(prev / contentColumns) === Math.floor(activeIndex / contentColumns)) {
          setActiveIndex(prev);
        }
      }
    } else if (e.key === 'Enter' && activeIndex >= 0) {
      e.preventDefault();
      const pc = publishers.length;
      const crc = creators.length;
      if (activeIndex < cc) {
        onContentClick(contents[activeIndex]);
      } else if (activeIndex < cc + pc) {
        onPublisherClick(publishers[activeIndex - cc]);
      } else if (activeIndex < cc + pc + crc) {
        onCreatorClick(creators[activeIndex - cc - pc]);
      } else {
        onSeriesClick(series[activeIndex - cc - pc - crc]);
      }
      onClose();
    } else if (e.key === 'Escape') {
      onClose();
    }
  });

  useEffect(() => {
    if (!showOverlay) return;
    document.addEventListener('keydown', onKeyDown, { capture: true });
    return () => {
      document.removeEventListener('keydown', onKeyDown, { capture: true });
    };
  }, [showOverlay]);

  return { activeIndex };
}
