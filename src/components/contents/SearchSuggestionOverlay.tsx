import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { SearchSuggestions } from '../../services/api';
import { SuggestionContentSection } from './SuggestionContentSection';
import { SuggestionPeopleSection } from './SuggestionPeopleSection';
import { SuggestionSeriesSection } from './SuggestionSeriesSection';

type ContentItem = SearchSuggestions['contents'][number];
type PublisherItem = SearchSuggestions['publishers'][number];
type CreatorItem = SearchSuggestions['creators'][number];
type SeriesItem = SearchSuggestions['series'][number];

interface Props {
  suggestions: SearchSuggestions;
  onContentClick: (item: ContentItem) => void;
  onPublisherClick: (item: PublisherItem) => void;
  onCreatorClick: (item: CreatorItem) => void;
  onSeriesClick: (item: SeriesItem) => void;
  onClose: () => void;
  activeIndex?: number;
  excludeRef?: React.RefObject<HTMLElement | null>;
}

export function SearchSuggestionOverlay({
  suggestions,
  onContentClick,
  onPublisherClick,
  onCreatorClick,
  onSeriesClick,
  onClose,
  activeIndex = -1,
  excludeRef
}: Props) {
  const { contents, publishers, creators, series } = suggestions;
  const hasContent =
    contents.length > 0 || publishers.length > 0 || creators.length > 0 || series.length > 0;
  const backdropRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const backdrop = backdropRef.current;
    const excludeEl = excludeRef?.current;
    if (!backdrop || !excludeEl || !hasContent) return;
    const getBorderRadius = (el: HTMLElement): number => {
      const r = parseFloat(getComputedStyle(el).borderTopLeftRadius);
      if (r > 0) return r;
      const child = el.firstElementChild as HTMLElement | null;
      return child ? parseFloat(getComputedStyle(child).borderTopLeftRadius) || 0 : 0;
    };
    const update = () => {
      const { left: x1, top: y1, right: x2, bottom: y2 } = excludeEl.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const r = getBorderRadius(excludeEl);
      const outer = `M 0 0 L ${vw} 0 L ${vw} ${vh} L 0 ${vh} Z`;
      const inner =
        r > 0
          ? `M ${x1} ${y1 + r} L ${x1} ${y2 - r} A ${r} ${r} 0 0 0 ${x1 + r} ${y2} L ${x2 - r} ${y2} A ${r} ${r} 0 0 0 ${x2} ${y2 - r} L ${x2} ${y1 + r} A ${r} ${r} 0 0 0 ${x2 - r} ${y1} L ${x1 + r} ${y1} A ${r} ${r} 0 0 0 ${x1} ${y1 + r} Z`
          : `M ${x1} ${y1} L ${x1} ${y2} L ${x2} ${y2} L ${x2} ${y1} Z`;
      backdrop.style.clipPath = `path('${outer} ${inner}')`;
    };
    update();
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('resize', update);
    };
  }, [hasContent, excludeRef]);

  if (!hasContent) return null;

  // 候補の通し番号は contents → publishers → creators → series の順（useOverlayNavigation と一致）
  const cc = contents.length,
    pc = publishers.length,
    crc = creators.length;
  const activeContentIdx = activeIndex < cc ? activeIndex : -1;
  const activePublisherIdx = activeIndex >= cc && activeIndex < cc + pc ? activeIndex - cc : -1;
  const activeCreatorIdx =
    activeIndex >= cc + pc && activeIndex < cc + pc + crc ? activeIndex - cc - pc : -1;
  const activeSeriesIdx = activeIndex >= cc + pc + crc ? activeIndex - cc - pc - crc : -1;

  return createPortal(
    <>
      {/* backdrop: z-[60] (> sidebar z-50) → ヘッダー・サイドバーも背景として暗くぼかす */}
      <div
        ref={backdropRef}
        data-testid='overlay-backdrop'
        className='fixed inset-0 z-[60] backdrop-blur-sm bg-black/20'
        onClick={onClose}
      />
      {/* dialog panel: z-[70] → backdrop より前面 */}
      <div className='fixed inset-0 z-[70] pointer-events-none'>
        <div
          role='dialog'
          aria-modal='true'
          className='max-w-3xl mx-auto mt-20 bg-card border border-border shadow-overlay rounded-xl animate-in fade-in slide-in-from-top-4 duration-300 overflow-hidden pointer-events-auto'
          onClick={(e) => e.stopPropagation()}
        >
          <div className='max-h-[70vh] overflow-y-auto divide-y divide-border/40'>
            <SuggestionContentSection
              contents={contents}
              onContentClick={onContentClick}
              activeIndex={activeContentIdx}
            />
            <SuggestionPeopleSection
              publishers={publishers}
              creators={creators}
              onPublisherClick={onPublisherClick}
              onCreatorClick={onCreatorClick}
              activePublisherIndex={activePublisherIdx}
              activeCreatorIndex={activeCreatorIdx}
            />
            <SuggestionSeriesSection
              series={series}
              onSeriesClick={onSeriesClick}
              activeIndex={activeSeriesIdx}
            />
          </div>
          <div className='border-t border-border rounded-b-xl px-6 py-3 flex items-center gap-4 text-xs text-muted-foreground'>
            <span>
              <kbd className='font-mono'>↑↓</kbd> 選択
            </span>
            <span>
              <kbd className='font-mono'>Enter</kbd> 決定
            </span>
          </div>
        </div>
      </div>
    </>,
    document.body
  );
}
