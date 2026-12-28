import { PeopleAvatar } from './PeopleAvatar';
import { FavoriteStarButton } from '../common/FavoriteStarButton';
import { PeopleThumbnailCell } from './PeopleThumbnailCell';
import type { PeopleCardPerson } from './PeopleCard';
import { cn } from '@/lib/utils';

interface PeopleGalleryCardProps {
  kind: 'creator' | 'publisher' | 'series';
  person: PeopleCardPerson;
  /** 年齢区分バッジの名前解決用（id → name） */
  maturityNameById?: Map<string, string>;
  onClick: () => void;
  /** サムネ1枚ごとのクリック。遷移先は呼び出し側が決める（router 非依存） */
  onThumbnailClick: (contentId: number) => void;
  /** 未指定なら星を出さない */
  onToggleFavorite?: (next: boolean) => void;
}

const SLOT_COUNT = 3;

function summaryText(kind: PeopleGalleryCardProps['kind'], person: PeopleCardPerson): string {
  if (kind === 'series') return `全${person.contentCount}巻`;
  if (kind === 'creator' && person.distinguishingText) {
    return `${person.distinguishingText}・${person.contentCount}件`;
  }
  return `${person.contentCount}件`;
}

/**
 * ギャラリー型の一覧カード（クリエイター / パブリッシャー / シリーズ）。
 * 上辺に枠なしの正方形サムネを 3 枚敷き、下の情報行でアバターをサムネ帯の下縁に半分重ねる。
 * props は PeopleCard と同形。サムネが本物の <button> のため本体は role='button' の div。
 */
export function PeopleGalleryCard({
  kind,
  person,
  maturityNameById,
  onClick,
  onThumbnailClick,
  onToggleFavorite
}: PeopleGalleryCardProps) {
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    onClick();
  };

  const thumbnails = person.thumbnails.slice(0, SLOT_COUNT);
  const emptyCount = SLOT_COUNT - thumbnails.length;

  return (
    <div
      role='button'
      tabIndex={0}
      onClick={onClick}
      onKeyDown={handleKeyDown}
      className={cn(
        'flex flex-col overflow-hidden rounded-xl border border-border bg-card text-left cursor-pointer',
        'transition-colors hover:border-border'
      )}
    >
      <div className='grid grid-cols-3 gap-0.5'>
        {thumbnails.map((t) => (
          <button
            key={t.contentId}
            type='button'
            className='block text-left'
            onClick={(e) => {
              e.stopPropagation();
              onThumbnailClick(t.contentId);
            }}
          >
            <PeopleThumbnailCell
              thumbnail={t}
              maturityName={
                t.maturityRatingId ? (maturityNameById?.get(t.maturityRatingId) ?? null) : null
              }
              className='rounded-none'
            />
          </button>
        ))}
        {Array.from({ length: emptyCount }, (_, i) => (
          <div
            key={`empty-${i}`}
            data-testid='gallery-empty-slot'
            className='aspect-square bg-muted'
          />
        ))}
      </div>
      {/* 上揃え: アバターの負の上マージンをサムネ帯へのはみ出しとして効かせる（下揃えだと押し戻される） */}
      <div className='flex items-start gap-3 px-3 pb-3'>
        <PeopleAvatar
          kind={kind}
          id={person.id}
          name={person.name}
          iconPath={person.iconPath}
          imageUrl={person.imageUrl}
          className={cn(
            'relative -mt-5 h-11 w-11 text-sm ring-2 ring-card',
            kind === 'series' ? 'rounded-sm' : 'rounded-full'
          )}
        />
        <div className='min-w-0 flex-1 pt-2'>
          <p className='truncate text-sm font-semibold'>{person.name}</p>
          <p className='truncate text-xs text-muted-foreground'>{summaryText(kind, person)}</p>
        </div>
        {onToggleFavorite && (
          <FavoriteStarButton
            isFavorite={person.isFavorite ?? false}
            onToggle={onToggleFavorite}
            className='self-center'
          />
        )}
      </div>
    </div>
  );
}
