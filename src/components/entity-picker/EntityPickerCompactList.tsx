import { Fragment, type KeyboardEvent } from 'react';
import { Check } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { isUsageBoundary, type RankedSuggestion } from '@/utils/entitySuggestions';
import { PeopleAvatar } from '../people/PeopleAvatar';
import { MatchedAliasHint } from './MatchedAliasHint';
import type { EntityPickerKind } from '@/utils/entityPickerOverviewCache';

interface EntityPickerCompactListProps {
  kind: EntityPickerKind;
  /** 並び順は呼び出し側（rankEntitySuggestions）が決める。このコンポーネントは並べ替えない */
  items: readonly RankedSuggestion[];
  selectedIds: ReadonlySet<number>;
  onToggle: (id: number) => void;
  /**
   * 複数選べるか。false なら listbox としても単一選択を名乗る（既定 true）。
   * 「選んだ瞬間に確定する」欄では true のままだと支援技術に嘘をつくことになる
   */
  multiSelectable?: boolean;
  /** 区切り見出しの文言。例:「漫画での実績なし」。未指定なら「実績なし」 */
  boundaryLabel?: string;
  className?: string;
}

const DEFAULT_BOUNDARY_LABEL = '実績なし';

/** Enter / Space で選択する。カード表示（PeopleCard の handleKeyDown）と同じ挙動に揃える */
function handleRowKeyDown(e: KeyboardEvent, select: () => void) {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  e.preventDefault();
  select();
}

/**
 * 人物選択モーダルのコンパクト表示。1行 40px 程度に詰めて 12〜15 件を一望できる密度にする。
 * 候補サジェストの `EntitySuggestionList` / `EntitySuggestionRow` は「1件選んで閉じる」ための
 * 部品で選択チェックを持たないため、共通化せず選択可能な行として書き下ろす。
 * 件数降順に並ぶ以上、実績あり→なしの境目は高々1箇所しか現れないので、位置を state に
 * 持たず `isUsageBoundary` で描画中に判定する。
 *
 * キーボード操作は各行を `tabIndex={0}` にして Tab で辿り、Enter / Space で選択する
 * （カード表示の `PeopleCard` と同じ挙動）。listbox の作法としては
 * `aria-activedescendant` + 矢印キーで単一のフォーカス点を動かす方が本格的だが、
 * ロービングフォーカスの管理（現在位置の state・検索での再構築・スクロール追従）を丸ごと
 * 抱えることになる。ここは十数件を一望する短いリストで Tab 移動でも辿り切れるため、
 * まず「キーボードで選べない」欠陥だけを塞ぐ範囲に留めた（必要になったら差し替える）。
 */
export function EntityPickerCompactList({
  kind,
  items,
  selectedIds,
  onToggle,
  multiSelectable = true,
  boundaryLabel,
  className
}: EntityPickerCompactListProps) {
  return (
    <ul role='listbox' aria-multiselectable={multiSelectable} className={cn('py-1', className)}>
      {items.map((item, index) => {
        const { person, count, matchedAlias } = item;
        const isSelected = selectedIds.has(person.id);
        const select = () => onToggle(person.id);
        return (
          <Fragment key={person.id}>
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
            <li
              role='option'
              aria-selected={isSelected}
              tabIndex={0}
              onClick={select}
              onKeyDown={(e) => handleRowKeyDown(e, select)}
              className={cn(
                'flex h-10 cursor-pointer items-center gap-2.5 rounded-lg px-2 text-sm',
                isSelected ? 'bg-primary-soft' : 'hover:bg-accent'
              )}
            >
              <PeopleAvatar
                kind={kind}
                id={person.id}
                name={person.name}
                iconPath={person.iconPath}
                imageUrl={person.imageUrl}
                className={cn('size-7 text-xs', kind === 'series' ? 'rounded-sm' : 'rounded-full')}
              />
              <span className='min-w-0 flex-1 truncate'>
                {person.name}
                {person.distinguishingText !== null && (
                  <span className='ml-1.5 text-xs text-muted-foreground'>
                    {person.distinguishingText}
                  </span>
                )}
                <MatchedAliasHint matchedAlias={matchedAlias} />
              </span>
              {count > 0 && (
                <Badge variant='secondary' className='shrink-0 font-normal tabular-nums'>
                  {count}件
                </Badge>
              )}
              <span
                className={cn(
                  'flex size-5 shrink-0 items-center justify-center rounded-full',
                  isSelected ? 'bg-primary text-primary-foreground' : 'text-transparent'
                )}
              >
                <Check size={13} />
              </span>
            </li>
          </Fragment>
        );
      })}
    </ul>
  );
}
