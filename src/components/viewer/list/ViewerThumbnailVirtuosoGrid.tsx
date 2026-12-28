/**
 * 責務: react-virtuoso の VirtuosoGrid を使った、ページ番号（1始まり）向け仮想化グリッドの殻
 * 利用元: ViewerThumbnailGrid（サムネイル一覧・ページ遷移）/ ViewerAttributeGrid（属性タブ）
 * 依存: react-virtuoso の VirtuosoGrid
 * 注意: サムネイルの中身（何を描くか）は持たない。`itemContent` に丸ごと委譲し、このコンポー
 *       ネントは仮想化・グリッド列幅（`thumbSize` → `THUMB_PX`）・gap だけを持つ。`itemContent`
 *       はページ番号（1始まり）で呼ぶ（VirtuosoGrid の index は 0始まりなのでここで +1 する）。
 */
import { forwardRef, useMemo, type ReactNode } from 'react';
import { VirtuosoGrid } from 'react-virtuoso';
import { cn } from '@/lib/utils';

export type ThumbSize = 'sm' | 'md' | 'lg';
// 非コンポーネントの値 export は react-refresh/only-export-components に弾かれるため
// モジュール内限定にする（サイズは thumbSize prop 経由でのみ外部から選べる）
const THUMB_PX: Record<ThumbSize, number> = { sm: 96, md: 128, lg: 176 };

interface Props {
  totalPages: number;
  initialPage: number;
  thumbSize?: ThumbSize;
  itemContent: (page: number) => ReactNode;
}

const GridItem = (props: React.HTMLAttributes<HTMLDivElement>) => <div {...props} />;
const GridHeader = () => <div className='h-4' />;
const GridFooter = () => <div className='h-4' />;

export function ViewerThumbnailVirtuosoGrid({
  totalPages,
  initialPage,
  thumbSize = 'md',
  itemContent
}: Props) {
  const components = useMemo(() => {
    const minPx = THUMB_PX[thumbSize];
    const List = forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
      ({ style, className, ...props }, ref) => (
        <div
          ref={ref}
          style={{ ...style, gridTemplateColumns: `repeat(auto-fill, minmax(${minPx}px, 1fr))` }}
          {...props}
          className={cn('grid gap-3 px-4', className)}
        />
      )
    );
    List.displayName = 'GridList';
    return { List, Item: GridItem, Header: GridHeader, Footer: GridFooter };
  }, [thumbSize]);

  return (
    <VirtuosoGrid
      style={{ height: '100%' }}
      totalCount={totalPages}
      initialTopMostItemIndex={{ index: Math.max(0, initialPage - 1), align: 'center' }}
      components={components}
      itemContent={(index) => itemContent(index + 1)}
    />
  );
}
