import { Fragment, memo } from 'react';
import { ChevronRight } from 'lucide-react';
import { cn } from '../../../lib/utils';
import type { CreatorInboxItem } from '../../../../server/helpers/inbox/creators/creatorInboxDtoTypes';
import { creatorRowSegments } from '../../../utils/creators/creatorInboxFilter';
import { payeeRowTag } from '../../../utils/payments/payeeFilter';

interface Props {
  item: CreatorInboxItem;
  selected: boolean;
  onSelect: (item: CreatorInboxItem) => void;
  /** SP の一覧 → 詳細の導線を示す「›」。既定 false（PC は出さない） */
  showChevron?: boolean;
  /** 一覧が `aria-activedescendant` で指す id */
  id?: string;
}

/**
 * クリエイターの 1 行（左ペイン）。アバター（名前の 1 文字）・名前・対応タグ・
 * 2 行目（プラットフォーム · 種類ごとの状況。データの無い種類は出さない）。
 * 未処理は太字の foreground、済みは muted。選択中は面（`bg-primary-soft`）と主色の文字だけで示す。
 * 行全体が 1 つの button（一覧は listbox）。
 */
export const CreatorInboxRow = memo(function CreatorInboxRow({
  item,
  selected,
  onSelect,
  showChevron,
  id
}: Props) {
  const mapped = item.match !== null;
  const segments = creatorRowSegments(item);
  return (
    <button
      id={id}
      type='button'
      role='option'
      aria-selected={selected}
      onClick={() => onSelect(item)}
      className={cn(
        'flex min-h-14 w-full items-center gap-3 rounded-lg px-2 py-2 text-left outline-none',
        selected ? 'bg-primary-soft text-primary' : 'hover:bg-accent'
      )}
    >
      <span
        aria-hidden
        className='flex size-8 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold text-muted-foreground'
      >
        {Array.from(item.name)[0] ?? '?'}
      </span>
      <span className='min-w-0 flex-1'>
        <span className='flex items-center gap-2'>
          <span className='min-w-0 flex-1 truncate text-sm font-semibold'>{item.name}</span>
          <span
            className={cn(
              'inline-flex h-5.5 shrink-0 items-center rounded-full px-2 text-[11px] font-medium',
              mapped ? 'bg-muted text-muted-foreground' : 'border border-warning text-warning'
            )}
          >
            {payeeRowTag(item)}
          </span>
        </span>
        <span className='block truncate text-xs font-medium tabular-nums text-muted-foreground'>
          {item.platform}
          {segments.map((s) => (
            <Fragment key={s.kind}>
              {' · '}
              <span className={s.pending ? 'font-bold text-foreground' : undefined}>{s.text}</span>
            </Fragment>
          ))}
        </span>
      </span>
      {showChevron && (
        <ChevronRight
          size={16}
          aria-hidden='true'
          className={cn('shrink-0', selected ? 'text-primary' : 'text-muted-foreground')}
        />
      )}
    </button>
  );
});
