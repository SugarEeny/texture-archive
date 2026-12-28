import { Fragment } from 'react';
import { cn } from '@/lib/utils';
import { isUsageBoundary, type RankedSuggestion } from '@/utils/entitySuggestions';
import { EntitySuggestionRow } from './EntitySuggestionRow';
import type { EntityPickerKind } from '@/utils/entityPickerOverviewCache';

interface EntitySuggestionListProps {
  kind: EntityPickerKind;
  /** 並び順は呼び出し側（rankEntitySuggestions）が決める。このコンポーネントは並べ替えない */
  items: readonly RankedSuggestion[];
  activeIndex: number;
  onSelect: (item: RankedSuggestion) => void;
  /** ホバーで選択位置を追随させる用。未指定ならホバーでは動かない */
  onActiveIndexChange?: (index: number) => void;
  /** 区切り線の見出し。例: 「漫画での実績なし」。未指定なら「実績なし」 */
  boundaryLabel?: string;
  /** 候補0件のときに出す内容（「+『〇〇』を追加」行など）。未指定なら何も出さない */
  emptyContent?: React.ReactNode;
  className?: string;
}

const DEFAULT_BOUNDARY_LABEL = '実績なし';

/**
 * 作者 / 出版社の候補リスト。件数降順に並んだ `items` を受け取り、実績あり→なしへ切り替わる
 * 位置（`isUsageBoundary`）に区切り見出しを1つだけ挟む。並び順が件数降順である以上、
 * 境目は高々1箇所しか現れないので、位置を state に持たず描画中に判定できる。
 * 区切り見出しと emptyContent は option ではないため `role='presentation'` の li で包む
 * （listbox の子として不正にならず、キーボード選択の index とも一致し続ける）。
 */
export function EntitySuggestionList({
  kind,
  items,
  activeIndex,
  onSelect,
  onActiveIndexChange,
  boundaryLabel,
  emptyContent,
  className
}: EntitySuggestionListProps) {
  return (
    <ul role='listbox' className={cn('py-1', className)}>
      {items.length === 0 && emptyContent !== undefined && (
        <li role='presentation' className='px-2 py-1.5 text-sm'>
          {emptyContent}
        </li>
      )}
      {items.map((item, index) => (
        <Fragment key={item.person.id}>
          {isUsageBoundary(items[index - 1], item) && (
            <li
              role='presentation'
              aria-hidden='true'
              className='flex items-center gap-2 px-2 pb-1 pt-2 text-xs text-muted-foreground'
            >
              <span className='shrink-0'>{boundaryLabel ?? DEFAULT_BOUNDARY_LABEL}</span>
              <span className='h-px flex-1 bg-border/60' />
            </li>
          )}
          <EntitySuggestionRow
            kind={kind}
            item={item}
            isActive={index === activeIndex}
            onSelect={() => onSelect(item)}
            onMouseEnter={() => onActiveIndexChange?.(index)}
          />
        </Fragment>
      ))}
    </ul>
  );
}
