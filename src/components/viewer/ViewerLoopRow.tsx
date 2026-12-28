/**
 * looping 中だけ表示する A/B 編集列 + しおり保存 + 解除。動画・音声ビューアー共用。
 * 狭い幅（<640px）では長さラベルとボタンの文字を畳み、行があふれないようにする。
 * `compact` はスマホ横画面（動画）用の、さらに詰めた見た目。
 */
import { BookmarkPlus, SlidersHorizontal, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { loopLengthLabel, type LoopRange } from '../../utils/loopRange';
import { ViewerLoopEdgeField } from './ViewerLoopEdgeField';
import { FLOATING_HOVER, FLOATING_ICON, FLOATING_TEXT_MUTED } from './floatingMenuStyles';

interface Props {
  range: LoopRange;
  onNudge: (edge: 'a' | 'b', dir: -1 | 1) => void;
  /** 指定されたときだけ「しおりとして保存」ボタンを出す（未指定＝まだその機能が無い呼び出し元） */
  onSaveBookmark?: () => void;
  onClear: () => void;
  /** 指定されたときだけ「詳細調整」ボタンを出す（区間の詳細調整モーダルを開く） */
  onOpenDetail?: () => void;
  stepLabel: string;
  /** スマホ横画面（動画 compact）。保存・解除をアイコンのみにし、長さラベルを省く */
  compact?: boolean;
  tone?: 'floating' | 'surface';
}

/** looping 中だけ表示する A/B 編集列。looping 以外は null（呼び出し側に分岐を書かせない） */
export function ViewerLoopRow({
  range,
  onNudge,
  onSaveBookmark,
  onClear,
  onOpenDetail,
  stepLabel,
  compact = false,
  tone = 'floating'
}: Props) {
  if (range.phase !== 'looping' || range.a == null || range.b == null) return null;

  const dividerClass = cn(
    'w-px h-5',
    tone === 'surface' ? 'bg-border' : 'bg-black/10 dark:bg-white/5'
  );
  const actionClass = cn(
    'inline-flex items-center justify-center gap-1 rounded-lg transition-colors',
    compact ? 'size-8' : 'h-8 px-2 text-xs font-medium',
    tone === 'surface' ? 'text-foreground hover:bg-accent' : `${FLOATING_ICON} ${FLOATING_HOVER}`
  );

  return (
    <div className='flex items-center gap-3'>
      <ViewerLoopEdgeField
        label='A'
        seconds={range.a}
        onNudge={(dir) => onNudge('a', dir)}
        stepLabel={stepLabel}
        tone={tone}
      />
      {!compact && <span className={dividerClass} />}
      <ViewerLoopEdgeField
        label='B'
        seconds={range.b}
        onNudge={(dir) => onNudge('b', dir)}
        stepLabel={stepLabel}
        tone={tone}
      />
      {/* 長さは SP（<640px）では畳む。A/B の時刻と微調整さえ残れば調節はできるので、
          狭いときは行があふれないことを優先する（実機で 390px 幅の溢れを確認して決めた） */}
      {!compact && <span className={cn(dividerClass, 'hidden sm:block')} />}
      {!compact && (
        <span
          className={cn(
            'hidden text-xs sm:inline',
            tone === 'surface' ? 'text-muted-foreground' : FLOATING_TEXT_MUTED
          )}
        >
          {loopLengthLabel(range)}
        </span>
      )}
      <div className='ml-auto flex items-center gap-3'>
        {onOpenDetail && (
          <button
            type='button'
            aria-label='詳細調整'
            onClick={onOpenDetail}
            className={actionClass}
          >
            <SlidersHorizontal className={compact ? 'size-4' : 'size-3.5'} />
            {!compact && <span className='hidden sm:inline'>詳細調整</span>}
          </button>
        )}
        {onSaveBookmark && (
          <button
            type='button'
            aria-label='ブックマークとして保存'
            onClick={onSaveBookmark}
            className={actionClass}
          >
            <BookmarkPlus className={compact ? 'size-4' : 'size-3.5'} />
            {!compact && <span className='hidden sm:inline'>ブックマークとして保存</span>}
          </button>
        )}
        <button type='button' aria-label='解除' onClick={onClear} className={actionClass}>
          <X className={compact ? 'size-4' : 'size-3.5'} />
          {!compact && <span className='hidden sm:inline'>解除</span>}
        </button>
      </div>
    </div>
  );
}
