import { PeopleAvatar } from './PeopleAvatar';
import { FavoriteStarButton } from '../common/FavoriteStarButton';
import { EntityLinkChips } from './EntityLinkChips';
import type { EntityLink } from '../../services/api';
import { formatPeopleSubline } from '../../utils/peopleSubline';
import { AdultTag } from '@/components/common/AdultTag';
import { cn } from '@/lib/utils';

interface PeopleDetailIdentityProps {
  kind: 'creator' | 'publisher' | 'series';
  id: number;
  name: string;
  distinguishingText?: string | null;
  aliases?: string[];
  iconPath?: string | null;
  totalCount: number;
  /** 外部リンクのチップ。無指定・空ならリンク用の領域ごと作らない */
  links?: EntityLink[];
  isFavorite?: boolean;
  onToggleFavorite?: (next: boolean) => void;
  /** カバーの 3:1 バナーが直前にあるか。ある場合、広い幅ではバナー下端に重なる帯、狭い幅ではバナーの下でアバターが下縁に半分重なる */
  hasCover?: boolean;
  /** 成人向けのとき名前の右に R18 を出す（クリエイターだけが渡す） */
  adult?: boolean;
}

// grid-template-areas: a=アバター n=名前+補足 l=リンク s=星。広さは親の `@container` で切り替える
// （1 つの DOM を CSS だけで組み替えるため、リンクを PC 用 / SP 用に 2 回描かない）。
// Tailwind が拾えるよう、クラスは完全なリテラルで書く
const GRID_WITH_LINKS =
  "grid-cols-[auto_1fr_auto] [grid-template-areas:'a_n_s'_'l_l_l'] gap-y-2 @2xl:grid-cols-[auto_1fr_auto_auto] @2xl:[grid-template-areas:'a_n_l_s'] @2xl:gap-y-0";
const GRID_NO_LINKS = "grid-cols-[auto_1fr_auto] [grid-template-areas:'a_n_s']";

/**
 * 詳細ヘッダーのアイデンティティ（アバター＋名前＋補足行＋リンク＋星）。
 * hasCover のとき、@2xl 以上では親（`relative`）のバナー下端へ重なる半透明の帯になり
 * （文字・リンク・星は on-art の固定色）、それ未満ではバナーの下に置いてアバターを下縁に重ねる。
 */
export function PeopleDetailIdentity({
  kind,
  id,
  name,
  distinguishingText,
  aliases,
  iconPath,
  totalCount,
  links,
  isFavorite,
  onToggleFavorite,
  hasCover = false,
  adult = false
}: PeopleDetailIdentityProps) {
  const hasLinks = !!links && links.length > 0;
  return (
    <div
      className={cn(
        'grid items-start gap-x-3 @2xl:items-center @2xl:gap-x-4',
        hasLinks ? GRID_WITH_LINKS : GRID_NO_LINKS,
        hasCover &&
          'px-3 @2xl:absolute @2xl:inset-x-0 @2xl:bottom-0 @2xl:rounded-b-xl @2xl:bg-on-art-scrim @2xl:px-4 @2xl:py-3 @2xl:text-on-art-fg'
      )}
    >
      <PeopleAvatar
        kind={kind}
        id={id}
        name={name}
        iconPath={iconPath}
        className={cn(
          'size-14 rounded-full text-xl [grid-area:a]',
          hasCover &&
            '-mt-7 relative z-[1] ring-4 ring-background @2xl:mt-0 @2xl:size-[72px] @2xl:ring-0'
        )}
      />
      <div className={cn('min-w-0 [grid-area:n]', hasCover && 'pt-1 @2xl:pt-0')}>
        <div className='flex min-w-0 items-center gap-2'>
          <p className='truncate text-lg font-bold'>{name}</p>
          {adult && (
            <AdultTag className={cn(hasCover && '@2xl:bg-on-art-scrim @2xl:text-on-art-danger')} />
          )}
        </div>
        <p
          className={cn(
            'truncate text-sm text-muted-foreground',
            hasCover && '@2xl:text-on-art-fg'
          )}
        >
          {formatPeopleSubline({ distinguishingText, totalCount, aliases })}
        </p>
      </div>
      {hasLinks && (
        <EntityLinkChips
          links={links}
          tone={hasCover ? 'auto' : 'default'}
          className='min-w-0 [grid-area:l] @2xl:justify-end'
        />
      )}
      {onToggleFavorite && (
        <FavoriteStarButton
          isFavorite={isFavorite ?? false}
          onToggle={onToggleFavorite}
          size={22}
          className={cn(
            'h-10 w-10 [grid-area:s]',
            hasCover &&
              (isFavorite
                ? '@2xl:hover:bg-on-art-track'
                : '@2xl:text-on-art-fg @2xl:hover:bg-on-art-track @2xl:hover:text-on-art-fg')
          )}
        />
      )}
    </div>
  );
}
