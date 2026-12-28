import { Bookmark, Search, X, type LucideIcon } from 'lucide-react';
import { cn } from '../../../lib/utils';
import type { BookmarkCarryPreviewResponse } from '../../../../server/helpers/bookmarkCarry/bookmarkCarryTypes';
import type { BookmarkListKind } from '../../bookmarkList/bookmarkListEntry';
import {
  buildBookmarkCarryView,
  type BookmarkCarryRowView,
  type BookmarkCarryView
} from './buildBookmarkCarryView';

export type BookmarkCarryState = 'loading' | 'error' | { data: BookmarkCarryPreviewResponse };

interface Props {
  state: BookmarkCarryState;
  /** 作品形式の種類（呼び出し側が kindOfType で求める） */
  kind: BookmarkListKind;
  /** 作品のサムネ URL（画像・動画以外の行の絵） */
  workThumb: string | null;
}

const BADGE: Record<
  BookmarkCarryRowView['outcome'],
  { label: string; icon: LucideIcon; className: string }
> = {
  delete: {
    label: '消える',
    icon: X,
    className: 'bg-destructive-soft text-destructive font-semibold'
  },
  match: { label: '絵で照合', icon: Search, className: 'bg-muted text-foreground' }
};

function OutcomeBadge({ outcome }: { outcome: BookmarkCarryRowView['outcome'] }) {
  const { label, icon: Icon, className } = BADGE[outcome];
  return (
    <span
      className={cn(
        'inline-flex h-5.5 shrink-0 items-center gap-1 rounded-full px-2 text-[11px] font-medium whitespace-nowrap',
        className
      )}
    >
      <Icon className='size-3' aria-hidden />
      {label}
    </span>
  );
}

function CarryRow({ row }: { row: BookmarkCarryRowView }) {
  return (
    <li className='flex h-11 items-center gap-2.5 border-b border-border px-3 last:border-b-0'>
      <span className='flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-sm border border-border bg-muted text-muted-foreground'>
        {row.thumbUrl ? (
          <img src={row.thumbUrl} alt='' loading='lazy' className='size-full object-contain' />
        ) : (
          <Bookmark className='size-4' aria-hidden />
        )}
      </span>
      <div className='min-w-0 flex-1'>
        <div className='flex min-w-0 gap-2 text-[13px] leading-[18px] whitespace-nowrap'>
          {row.position && <b className='shrink-0 font-semibold'>{row.position}</b>}
          <span className={cn('min-w-0 truncate', !row.comment && 'text-muted-foreground')}>
            {row.comment ?? 'コメントなし'}
          </span>
        </div>
        <div className='truncate text-[11px] leading-3.5 text-muted-foreground'>{row.reason}</div>
      </div>
      <OutcomeBadge outcome={row.outcome} />
    </li>
  );
}

function Loaded({ view }: { view: BookmarkCarryView }) {
  return (
    <>
      <div className='flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-sm'>
        <b className='font-semibold'>ブックマークの行方</b>
        <span className='text-xs'>{view.summary}</span>
      </div>
      {view.rows.length > 0 && (
        <ul className='max-h-[242px] overflow-y-auto rounded-lg border border-border bg-card'>
          {view.rows.map((r) => (
            <CarryRow key={r.key} row={r} />
          ))}
        </ul>
      )}
      {(view.listNote || view.footnote) && (
        <p className='text-xs leading-[18px]'>
          {view.listNote}
          {view.footnote}
        </p>
      )}
      {view.others && <p className='text-xs leading-[18px] text-muted-foreground'>{view.others}</p>}
    </>
  );
}

/** 確認モーダルの「ブックマークの行方」。props で動く（取得は呼び出し側） */
export function ConfirmBookmarkCarry({ state, kind, workThumb }: Props) {
  if (state === 'loading') {
    return (
      <p className='text-xs text-muted-foreground' aria-busy='true'>
        ブックマークの行方を確かめています…
      </p>
    );
  }
  if (state === 'error') {
    return (
      <p className='text-xs text-muted-foreground'>
        ブックマークの行方を確かめられませんでした（更新はできます）
      </p>
    );
  }
  const view = buildBookmarkCarryView(state.data, kind, workThumb);
  if (view.empty) return null;
  return (
    <div className='flex flex-col gap-2' data-testid='confirm-bookmark-carry'>
      <Loaded view={view} />
    </div>
  );
}
