/**
 * 責務: ギャラリー「差分」タブの「この作品でグループに入っていないページ」折りたたみ
 * 利用元: ViewerDiffListBody
 * 依存: ViewerDiffThumbItem（サムネ1枚）/ utils/diffGroups の diffPageKey
 * 注意: 家族全体ではなく**今開いている作品だけ**のページ番号を受ける — サーバは他メンバーの
 *       総ページ数を返さないため、家族全体の「グループ外」は計算できない（呼び出し側が
 *       `totalPages` と `groupedPagesOf(groups, contentId)` から差分を作って渡す）。
 *       既定で閉じており、開いたときだけ子を描く（数百枚になり得るため常時描画しない）。
 *       0 件なら見出しごと何も描かない。
 */
import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ViewerDiffThumbItem } from './ViewerDiffThumbItem';
import { diffPageKey } from '../../../utils/diffGroups';
import type { DiffGroupPageRef } from '../../../types/diffGroups';

interface Props {
  contentId: number;
  pages: number[];
  currentPage: number;
  /** null = 選択モードでない */
  selection: { isSelected: (ref: DiffGroupPageRef) => boolean } | null;
  onActivate: (ref: DiffGroupPageRef) => void;
}

export function ViewerDiffUngroupedSection({
  contentId,
  pages,
  currentPage,
  selection,
  onActivate
}: Props) {
  const [open, setOpen] = useState(false);
  if (pages.length === 0) return null;

  return (
    <div className='flex flex-col gap-2'>
      <button
        type='button'
        onClick={() => setOpen((v) => !v)}
        className='flex items-center gap-1 self-start text-sm text-muted-foreground'
      >
        <ChevronRight
          className={cn('size-4 shrink-0 transition-transform', open && 'rotate-90')}
          aria-hidden
        />
        この作品でグループに入っていないページ（{pages.length}）
      </button>
      {open && (
        <div className='flex flex-wrap gap-2 [content-visibility:auto] [contain-intrinsic-size:auto_96px]'>
          {pages.map((page) => {
            const ref: DiffGroupPageRef = { contentId, page };
            return (
              <ViewerDiffThumbItem
                key={diffPageKey(ref)}
                page={ref}
                isCurrent={page === currentPage}
                selectable={selection !== null}
                selected={selection ? selection.isSelected(ref) : false}
                onActivate={onActivate}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}
