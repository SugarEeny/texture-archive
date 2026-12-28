import { useState } from 'react';
import { ChevronDown, ChevronRight, X } from 'lucide-react';
import type {
  BookmarkCarryItem,
  BookmarkCarryResult
} from '../../../server/helpers/bookmarkCarry/bookmarkCarryTypes';
import type { BookmarkListKind } from '../bookmarkList/bookmarkListEntry';
import {
  bookmarkPositionLabel,
  CARRY_REASON_LABEL
} from '../edit-content/confirm/buildBookmarkCarryView';
import {
  carriedCount,
  formatBookmarkResultHeadline,
  formatCarriedBreakdown
} from '../../utils/uploadTasks/uploadTaskFormat';

interface Props {
  result: BookmarkCarryResult;
  /** 作品形式の種類。分からなければ null（位置は出さない） */
  kind: BookmarkListKind | null;
}

/** 「p.31「ここで泣いた」」。コメントが無ければ位置だけ */
function itemLabel(item: BookmarkCarryItem, kind: BookmarkListKind | null): string {
  const pos = kind ? bookmarkPositionLabel(item, kind) : '';
  const comment = item.comment?.trim() ? `「${item.comment}」` : '';
  return `${pos}${comment}` || 'ブックマーク';
}

function ItemLine({
  item,
  kind,
  deleted
}: {
  item: BookmarkCarryItem;
  kind: BookmarkListKind | null;
  deleted: boolean;
}) {
  return (
    <div className='flex items-start gap-2'>
      {deleted ? (
        <X className='mt-0.5 size-3.5 shrink-0 text-destructive' aria-hidden />
      ) : (
        <span className='size-3.5 shrink-0' />
      )}
      <div className='min-w-0'>
        <span className='block truncate'>{itemLabel(item, kind)}</span>
        <span className='block text-[11px] leading-3.5 text-muted-foreground'>
          {CARRY_REASON_LABEL[item.reason]}
        </span>
      </div>
    </div>
  );
}

/** 上限で切られた分の「ほか N 件」 */
function More({ total, shown }: { total: number; shown: number }) {
  return total > shown ? (
    <span className='text-muted-foreground'>ほか {total - shown} 件</span>
  ) : null;
}

/** タスク詳細の「ブックマーク」ブロック。引き継ぎ・削除が両方 0 なら何も描かない */
export function TaskBookmarkResult({ result, kind }: Props) {
  const [open, setOpen] = useState(false);
  const headline = formatBookmarkResultHeadline(result);
  const others = result.others.carried + result.others.deleted;
  if (!headline) return null;
  const carried = carriedCount(result);
  const breakdown = formatCarriedBreakdown(result);
  return (
    <div
      data-testid='task-bookmark-result'
      className='mb-3 ml-[calc(1rem+3.75rem)] mr-4 flex gap-3 rounded-lg bg-muted p-3 text-xs @max-2xl:ml-4'
    >
      <span className='w-21 shrink-0 font-medium text-muted-foreground'>ブックマーク</span>
      <div className='flex min-w-0 flex-1 flex-col gap-1'>
        <b className='font-semibold'>{headline}</b>
        {breakdown && <span className='text-muted-foreground'>{breakdown}</span>}
        {result.deletedItems.map((it) => (
          <ItemLine key={it.bookmarkId} item={it} kind={kind} deleted />
        ))}
        <More total={result.deleted} shown={result.deletedItems.length} />
        {carried > 0 && result.carriedItems.length > 0 && (
          <>
            <button
              type='button'
              aria-expanded={open}
              onClick={() => setOpen((v) => !v)}
              className='inline-flex h-5 items-center gap-1 self-start font-semibold text-primary'
            >
              {open ? (
                <ChevronDown className='size-3.5' aria-hidden />
              ) : (
                <ChevronRight className='size-3.5' aria-hidden />
              )}
              {open ? '引き継いだ分を閉じる' : `引き継いだ ${carried} 件を表示`}
            </button>
            {open && (
              <>
                {result.carriedItems.map((it) => (
                  <ItemLine key={it.bookmarkId} item={it} kind={kind} deleted={false} />
                ))}
                <More total={carried} shown={result.carriedItems.length} />
              </>
            )}
          </>
        )}
        {others > 0 && (
          <span className='text-muted-foreground'>
            ほかのユーザーのブックマーク 引き継ぎ {result.others.carried} ・ 削除{' '}
            {result.others.deleted}
          </span>
        )}
      </div>
    </div>
  );
}
