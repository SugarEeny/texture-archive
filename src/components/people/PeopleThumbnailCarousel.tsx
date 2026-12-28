import { useCallback, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { PeopleThumbnailCell, type PeopleCardThumbnail } from './PeopleThumbnailCell';
import { cn } from '@/lib/utils';

interface Props {
  thumbnails: PeopleCardThumbnail[];
  /**
   * 1枚あたりの幅を決める class。伸縮させないので並びが揃う。
   * リスト表示は固定幅（`w-40`）、カード表示はカード幅の1/3（`basis-[…]`）を渡す
   */
  itemClassName: string;
  /** 年齢区分バッジの名前解決用（id → name） */
  maturityNameById?: Map<string, string>;
  /** 並べきれていない作品があるか（末尾に「もっと見る」を出す） */
  hasMore: boolean;
  onThumbnailClick: (contentId: number) => void;
  onMoreClick: () => void;
  /**
   * 外枠に足す class。リスト表示は行（flex）の残り幅を占めるため `flex-1` を渡す。
   * カード表示は縦 flex の子になるので渡さない（`flex-1` を付けると高さが潰れる）
   */
  className?: string;
}

/** 送りボタン1回で動かす量（表示幅の8割。端に次の1枚を残して連続性を保つ） */
const SCROLL_RATIO = 0.8;

/**
 * クリエイター / パブリッシャー一覧の代表サムネを横スクロールで見せる領域（カルーセル）。
 * タグ一覧の行（TagRow）と人物選択モーダルのカード（PeopleCard）で共用する。
 * サムネは伸縮しない固定幅で、入りきらない分は横スクロールで見せる。
 *
 * ドラッグによるスクロールは実装しない: 親（行 / カード）が role='button' のため、
 * ドラッグ終了時のクリックで人物ページへ誤遷移する。代わりにホバーで出る送りボタンと
 * ネイティブの横スワイプ（トラックパッド / タッチ / Shift+ホイール）で操作する。
 *
 * 端のフェードは背景色に依存しない mask-image で掛ける（ホバー背景が変わっても破綻しない）。
 */
export function PeopleThumbnailCarousel({
  thumbnails,
  itemClassName,
  maturityNameById,
  hasMore,
  onThumbnailClick,
  onMoreClick,
  className
}: Props) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const [edges, setEdges] = useState({ left: false, right: false });

  // 要素が付いた時点で1回測り、以後は scroll と リサイズで測り直す。
  // ref コールバックのクリーンアップ（React 19）で購読を解除する
  const attachScroller = useCallback((el: HTMLDivElement | null) => {
    scrollerRef.current = el;
    if (!el) return;
    const update = () => {
      const max = el.scrollWidth - el.clientWidth;
      setEdges({ left: el.scrollLeft > 1, right: el.scrollLeft < max - 1 });
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    el.addEventListener('scroll', update, { passive: true });
    return () => {
      observer.disconnect();
      el.removeEventListener('scroll', update);
    };
  }, []);

  const scrollByPage = (direction: 1 | -1) => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollBy({ left: direction * el.clientWidth * SCROLL_RATIO, behavior: 'smooth' });
  };

  const handleArrowClick = (e: React.MouseEvent, direction: 1 | -1) => {
    e.stopPropagation();
    scrollByPage(direction);
  };

  return (
    <div className={cn('group/thumbs relative min-w-0', className)}>
      <div
        ref={attachScroller}
        data-testid='people-thumbnail-carousel'
        className='ta-no-scrollbar flex snap-x gap-1.5 overflow-x-auto'
        style={{ maskImage: buildFadeMask(edges) }}
      >
        {thumbnails.map((thumbnail) => (
          <button
            key={thumbnail.contentId}
            type='button'
            onClick={(e) => {
              e.stopPropagation();
              onThumbnailClick(thumbnail.contentId);
            }}
            className={cn('group/thumb relative shrink-0 snap-start', itemClassName)}
          >
            <PeopleThumbnailCell
              thumbnail={thumbnail}
              maturityName={
                thumbnail.maturityRatingId
                  ? (maturityNameById?.get(thumbnail.maturityRatingId) ?? null)
                  : null
              }
            />
            <div className='absolute inset-0 rounded-lg bg-black/0 transition-colors group-hover/thumb:bg-black/20 pointer-events-none' />
          </button>
        ))}
        {hasMore && (
          <button
            type='button'
            onClick={(e) => {
              e.stopPropagation();
              onMoreClick();
            }}
            className={cn(
              'flex shrink-0 snap-start aspect-square flex-col items-center justify-center gap-1',
              'rounded-lg border border-border bg-muted text-xs text-muted-foreground',
              'transition-colors hover:bg-accent hover:text-foreground',
              itemClassName
            )}
          >
            <ChevronRight size={18} />
            もっと見る
          </button>
        )}
      </div>
      {edges.left && <ArrowButton direction={-1} onClick={handleArrowClick} />}
      {edges.right && <ArrowButton direction={1} onClick={handleArrowClick} />}
    </div>
  );
}

/** 端のフェード。スクロールできる側だけ掛ける（両端が常に薄いと端の1枚が読めなくなる） */
function buildFadeMask({ left, right }: { left: boolean; right: boolean }): string | undefined {
  if (!left && !right) return undefined;
  const start = left ? 'transparent 0, black 32px' : 'black 0';
  const end = right ? 'black calc(100% - 32px), transparent 100%' : 'black 100%';
  return `linear-gradient(to right, ${start}, ${end})`;
}

function ArrowButton({
  direction,
  onClick
}: {
  direction: 1 | -1;
  onClick: (e: React.MouseEvent, direction: 1 | -1) => void;
}) {
  const Icon = direction === 1 ? ChevronRight : ChevronLeft;
  return (
    <button
      type='button'
      aria-label={direction === 1 ? '次のサムネイル' : '前のサムネイル'}
      onClick={(e) => onClick(e, direction)}
      className={cn(
        'absolute top-1/2 -translate-y-1/2 z-10 flex size-8 items-center justify-center',
        'rounded-full border border-border bg-card text-muted-foreground shadow-overlay',
        'opacity-0 transition-opacity group-hover/thumbs:opacity-100 focus-visible:opacity-100',
        'hover:bg-accent hover:text-foreground',
        direction === 1 ? 'right-1' : 'left-1'
      )}
    >
      <Icon size={16} />
    </button>
  );
}
