/**
 * 責務: ギャラリー「差分」タブの1グループぶん（見出し行 + 折返しサムネイルグリッド）
 * 利用元: 差分タブの束ね（次段。「グループ外のページ」にも title を変えて同じ部品を使う）
 * 依存: ViewerDiffThumbItem（サムネ1枚）/ utils/diffGroups の diffPageKey
 * 注意: グループ固有の文言（「グループ N」「グループ外のページ」等）は持たない —
 *       呼び出し側が title として渡す。仮想化しない（1グループは数枚〜数十枚が前提）。
 *       ラッパに `content-visibility:auto` を付け、画面外グループの描画コストを下げる
 *       （react-performance 規約。全体の合計は数百ページになりうる）。
 */
import { cn } from '@/lib/utils';
import { ViewerDiffThumbItem } from './ViewerDiffThumbItem';
import { diffPageKey } from '../../../utils/diffGroups';
import type { DiffGroupPageRef } from '../../../types/diffGroups';

interface Props {
  title: string;
  count: number;
  rangeLabel: string | null;
  pages: DiffGroupPageRef[];
  currentKey: string | null;
  /** null = 選択モードでない */
  selection: { isSelected: (ref: DiffGroupPageRef) => boolean } | null;
  variantLabelFor: (contentId: number) => string | undefined;
  onActivate: (page: DiffGroupPageRef) => void;
}

export function ViewerDiffGroupSection({
  title,
  count,
  rangeLabel,
  pages,
  currentKey,
  selection,
  variantLabelFor,
  onActivate
}: Props) {
  return (
    <div className='flex flex-col gap-2'>
      <div className='flex items-baseline gap-1.5 text-sm'>
        <span className='font-medium'>{title}</span>
        <span className='text-muted-foreground'>·</span>
        <span className='text-muted-foreground'>{count} 枚</span>
        {rangeLabel && (
          <>
            <span className='text-muted-foreground'>·</span>
            <span className='text-muted-foreground'>{rangeLabel}</span>
          </>
        )}
      </div>
      <div
        className={cn(
          // p-1 -m-1: content-visibility:auto の paint containment が要素の外側の ring（2px）を切るので描画域を確保する
          '-m-1 flex flex-wrap gap-2 p-1',
          '[content-visibility:auto] [contain-intrinsic-size:auto_96px]'
        )}
      >
        {pages.map((page) => {
          const key = diffPageKey(page);
          return (
            <ViewerDiffThumbItem
              key={key}
              page={page}
              isCurrent={currentKey === key}
              selectable={selection !== null}
              selected={selection ? selection.isSelected(page) : false}
              variantLabel={variantLabelFor(page.contentId)}
              onActivate={onActivate}
            />
          );
        })}
      </div>
    </div>
  );
}
