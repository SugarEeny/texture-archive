import { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatTime } from '../../utils/formatTime';
import { parseTimeInput } from '../../utils/parseTimeInput';
import type { ContentDetailBookmark } from '../../types/ui';

interface Props {
  /** 開いた時点の再生位置(ms) */
  startMs: number;
  /** 既存ブックマーク（編集時） */
  bookmark?: ContentDetailBookmark;
  /** A-B 区間リピートから持ち込んだ終了(ms)。新規モードの範囲初期値に使う（第15段） */
  initialEndMs?: number;
  /** 曲単体のしおり（時刻なし）。点/範囲と時刻を出さずコメントだけにする */
  timeless?: boolean;
  isModified: boolean;
  onReset: () => void;
  onStateChange: (state: BookmarkState) => void;
}

export interface BookmarkState {
  isRange: boolean;
  startMs: number;
  endMs: number | undefined;
  comment: string;
}

function initialState(
  startMs: number,
  bookmark?: ContentDetailBookmark,
  initialEndMs?: number
): BookmarkState {
  // bookmark.positionEnd（編集時）を優先し、無ければ openRange 由来の initialEndMs を使う
  const endMs = bookmark?.positionEnd ?? initialEndMs;
  return {
    isRange: endMs != null,
    startMs: bookmark?.positionStart ?? startMs,
    endMs: endMs ?? undefined,
    comment: bookmark?.comment ?? ''
  };
}

/** しおりの追加/編集フィールド（点/範囲トグル＋mm:ss 入力）。動画・音声で共用する。 */
export function MomentBookmarkFields({
  startMs,
  bookmark,
  initialEndMs,
  timeless = false,
  isModified,
  onReset,
  onStateChange
}: Props) {
  const [state, setState] = useState<BookmarkState>(() =>
    initialState(startMs, bookmark, initialEndMs)
  );

  function update(patch: Partial<BookmarkState>) {
    const next = timeless
      ? { ...state, ...patch, isRange: false, startMs: 0, endMs: undefined }
      : { ...state, ...patch };
    setState(next);
    onStateChange(next);
  }

  const startInput = formatTime(state.startMs / 1000);
  const endParsed = state.endMs != null ? parseTimeInput(formatTime(state.endMs / 1000)) : null;

  return (
    <div className='px-4 pt-3 pb-2 border-b border-border shrink-0'>
      <div className='flex items-center gap-1.5 mb-2'>
        <span
          className={cn(
            'text-xs font-semibold uppercase tracking-wide',
            isModified ? 'text-warning' : 'text-muted-foreground'
          )}
        >
          ブックマーク
        </span>
        {isModified && (
          <button
            type='button'
            aria-label='ブックマークをリセット'
            onClick={() => {
              setState(initialState(startMs, bookmark, initialEndMs));
              onReset();
            }}
            className='text-muted-foreground hover:text-foreground'
          >
            <RotateCcw size={11} />
          </button>
        )}
      </div>

      {!timeless && (
        <>
          {/* 点/範囲トグル */}
          <div className='flex gap-2 mb-2'>
            <label className='flex items-center gap-1.5 cursor-pointer select-none'>
              <input
                type='radio'
                name='bm-type'
                checked={!state.isRange}
                onChange={() => update({ isRange: false, endMs: undefined })}
                className='accent-primary'
              />
              <span className='text-sm text-foreground'>点</span>
            </label>
            <label className='flex items-center gap-1.5 cursor-pointer select-none'>
              <input
                type='radio'
                name='bm-type'
                checked={state.isRange}
                onChange={() => update({ isRange: true })}
                className='accent-primary'
              />
              <span className='text-sm text-foreground'>範囲</span>
            </label>
          </div>

          {/* 開始時刻（表示のみ・現在位置で固定） */}
          <div className='flex items-center gap-2 text-sm mb-1.5'>
            <span className='text-muted-foreground text-xs w-10 shrink-0'>開始</span>
            <span className='tabular-nums text-foreground'>{startInput}</span>
          </div>

          {/* 終了時刻（範囲時のみ） */}
          {state.isRange && (
            <div className='flex items-center gap-2 mb-1.5'>
              <span className='text-muted-foreground text-xs w-10 shrink-0'>終了</span>
              <input
                type='text'
                defaultValue={endParsed != null ? formatTime(endParsed) : ''}
                placeholder='mm:ss'
                onChange={(e) => {
                  const sec = parseTimeInput(e.target.value);
                  update({ endMs: sec != null ? Math.round(sec * 1000) : undefined });
                }}
                className='w-20 rounded-lg border border-border bg-background px-2 py-0.5 text-sm tabular-nums'
              />
            </div>
          )}
        </>
      )}

      {/* コメント */}
      <textarea
        value={state.comment}
        onChange={(e) => update({ comment: e.target.value })}
        placeholder='コメント（任意）'
        rows={2}
        className='mt-1 w-full resize-none rounded-lg border border-border bg-background px-2 py-1 text-sm'
      />
    </div>
  );
}
