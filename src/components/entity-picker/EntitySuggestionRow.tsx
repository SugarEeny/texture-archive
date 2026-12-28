import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import type { RankedSuggestion } from '@/utils/entitySuggestions';
import { PeopleAvatar } from '../people/PeopleAvatar';
import { MatchedAliasHint } from './MatchedAliasHint';
import type { EntityPickerKind } from '@/utils/entityPickerOverviewCache';

interface EntitySuggestionRowProps {
  kind: EntityPickerKind;
  item: RankedSuggestion;
  /** キーボードで選択中の行（ハイライト対象） */
  isActive: boolean;
  onSelect: () => void;
  /** ホバーで activeIndex を動かす用。未指定ならホバーで選択位置は動かない */
  onMouseEnter?: () => void;
}

/**
 * 作者 / 出版社の候補1件ぶんの行。アバター(28px) / 名前 / 識別テキスト / 件数バッジ を
 * 高さ 40px 程度の1行に詰める。`role='option'` はこの行が持ち、リスト側（EntitySuggestionList）が
 * `role='listbox'` を持つ。
 * 識別テキストは同名別人を見分ける唯一の手掛かりなので、名前があれば必ず出す。
 * 件数バッジは実績のある候補（count > 0）にだけ出す。0件を「0件」と描くと視線を奪うだけで情報が無い。
 * シリーズのアバターだけ角丸を弱める（rounded-sm=4px。docs/design_system.md §4 の例外）: 絵が作品の表紙なので、丸く抜くと絵柄が削れて見分けが付かなくなる。
 */
export function EntitySuggestionRow({
  kind,
  item,
  isActive,
  onSelect,
  onMouseEnter
}: EntitySuggestionRowProps) {
  const { person, count, matchedAlias } = item;

  // mousedown を止めないと input からフォーカスが外れ、click が届く前に候補が閉じる
  const handleMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
  };

  return (
    <li
      role='option'
      aria-selected={isActive}
      onMouseDown={handleMouseDown}
      onClick={onSelect}
      onMouseEnter={onMouseEnter}
      className={cn(
        'flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm',
        isActive ? 'bg-accent text-accent-foreground' : 'hover:bg-accent'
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
          <span className='ml-1.5 text-xs text-muted-foreground'>{person.distinguishingText}</span>
        )}
        <MatchedAliasHint matchedAlias={matchedAlias} />
      </span>
      {count > 0 && (
        <Badge variant='secondary' className='shrink-0 font-normal tabular-nums'>
          {count}件
        </Badge>
      )}
    </li>
  );
}
