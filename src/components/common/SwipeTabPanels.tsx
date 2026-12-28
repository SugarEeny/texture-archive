/**
 * 責務: タブの中身を「前・今・次」の 3 枠で横に並べ、横スワイプで隣のタブへ切り替える枠。
 *       今の枠は縦スクロールの容器。隣の枠はドラッグが始まった間だけ描く（それ以外は空）。
 * 利用元: 設定画面のカテゴリ切り替え / ViewerListModal のタブ切り替え
 * 依存: useSwipeTabs（指追従・確定・click 抑止）
 * 注意:
 *   - トラックの transform は useSwipeTabs が直接書く（基準は translateX(-100%)）。style に transform を
 *     書かない（再レンダーで上書きして追従が飛ぶため）。
 *   - 隣の枠の中身は renderPreview があればそれ、無ければ renderPanel。重い中身は renderPreview で軽くする。
 *   - スワイプ直後の合成 click は外側の onClickCapture で 1 回だけ捨てる（stopPropagation + preventDefault）。
 *   - 外側は overflow-hidden + touch-pan-y。高さは className で与える（今の枠が縦スクロールする）。
 *   - スワイプを始めたくない領域は `data-no-tab-swipe` を付ける。
 */
import { useState, type ReactNode } from 'react';
import { useSwipeTabs } from '@/hooks/useSwipeTabs';
import { cn } from '@/lib/utils';

/** 3 枠に共通の大きさ。トラックの中で 1 枠 = 外側の幅 100% */
const SLOT = 'h-full w-full flex-none';

interface SwipeTabPanelsProps {
  activeIndex: number;
  count: number;
  onChange: (nextIndex: number) => void;
  renderPanel: (index: number) => ReactNode;
  /** 隣の枠（ドラッグ中だけ描く）の軽量版。省略時は renderPanel */
  renderPreview?: (index: number) => ReactNode;
  enabled?: boolean;
  /** 外側（overflow-hidden）の className。高さをここで決める */
  className?: string;
  /**
   * 3 枠すべてに付ける className（余白など）。隣の枠にも付けないと、ドラッグ中は余白なしで描かれ
   * 確定した瞬間に余白が付いて中身が跳ねる。縦スクロールは今の枠だけ（隣は overflow-hidden）
   */
  panelClassName?: string;
}

export function SwipeTabPanels({
  activeIndex,
  count,
  onChange,
  renderPanel,
  renderPreview,
  enabled = true,
  className,
  panelClassName
}: SwipeTabPanelsProps) {
  const [outer, setOuter] = useState<HTMLDivElement | null>(null);
  const { attachTrack, consumeSuppressedClick, isDragging } = useSwipeTabs({
    el: outer,
    enabled,
    index: activeIndex,
    count,
    onChange
  });

  const renderNeighbor = (index: number): ReactNode => {
    if (!isDragging || index < 0 || index >= count) return null;
    return (renderPreview ?? renderPanel)(index);
  };

  const handleClickCapture = (e: React.MouseEvent) => {
    if (!consumeSuppressedClick()) return;
    e.stopPropagation();
    e.preventDefault();
  };

  return (
    <div
      ref={setOuter}
      className={cn('min-h-0 touch-pan-y overflow-hidden', className)}
      onClickCapture={handleClickCapture}
    >
      <div ref={attachTrack} className='flex h-full w-full'>
        <div data-slot='prev' className={cn(SLOT, 'overflow-hidden', panelClassName)}>
          {renderNeighbor(activeIndex - 1)}
        </div>
        <div data-slot='current' className={cn(SLOT, 'overflow-y-auto', panelClassName)}>
          {renderPanel(activeIndex)}
        </div>
        <div data-slot='next' className={cn(SLOT, 'overflow-hidden', panelClassName)}>
          {renderNeighbor(activeIndex + 1)}
        </div>
      </div>
    </div>
  );
}
