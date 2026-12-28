import { PeopleAvatar } from './PeopleAvatar';
import { PeopleThumbnailCarousel } from './PeopleThumbnailCarousel';
import { FavoriteStarButton } from '../common/FavoriteStarButton';
import type { PeopleCardThumbnail } from './PeopleThumbnailCell';
import { cn } from '@/lib/utils';

export type { PeopleCardThumbnail };

export interface PeopleCardPerson {
  id: number;
  name: string;
  distinguishingText?: string | null;
  /** series はアイコンを持たないため optional */
  iconPath?: string | null;
  /** アバターに使う画像 URL の直接指定。iconPath より優先（series の代表サムネ用） */
  imageUrl?: string | null;
  contentCount: number;
  thumbnails: PeopleCardThumbnail[];
  /** お気に入り状態。一覧側で favoritesStore とマージして載せる */
  isFavorite?: boolean;
}

interface PeopleCardProps {
  kind: 'creator' | 'publisher' | 'series';
  person: PeopleCardPerson;
  /** 年齢区分バッジの名前解決用（id → name）。未指定ならバッジは種別のみ */
  maturityNameById?: Map<string, string>;
  onClick: () => void;
  /** サムネ1枚ごとのクリック。遷移先は呼び出し側が決める（このコンポーネントは router 非依存） */
  onThumbnailClick: (contentId: number) => void;
  /** 未指定なら星を出さない（お気に入りを持たない画面向け） */
  onToggleFavorite?: (next: boolean) => void;
}

// 1枚あたりの幅はカード幅の1/3（gap-1.5 = 6px が2つぶん引かれる）。
// 3枚ちょうど収まり、4枚目以降は横スクロールで見せる
const THUMBNAIL_ITEM_WIDTH = 'basis-[calc((100%-0.75rem)/3)]';

/**
 * クリエイター / パブリッシャー / シリーズ一覧カード: 代表サムネの横スクロール領域＋アバター＋名前＋作品数。
 * サムネはカード幅の1/3で3枚ぶん見え、残りは横スクロール（PeopleThumbnailCarousel。リスト表示と共用）。
 * サムネは個別クリックで onThumbnailClick を呼ぶ（遷移先の決定は呼び出し側。PeopleGalleryCard.tsx と同型）ため、
 * カード本体は role='button' の div（サムネ側が本物の <button> のためネスト不可）。
 */
export function PeopleCard({
  kind,
  person,
  maturityNameById,
  onClick,
  onThumbnailClick,
  onToggleFavorite
}: PeopleCardProps) {
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    onClick();
  };

  return (
    <div
      role='button'
      tabIndex={0}
      onClick={onClick}
      onKeyDown={handleKeyDown}
      className={cn(
        'flex flex-col gap-3 rounded-xl border border-border bg-card p-3 text-left cursor-pointer',
        'transition-colors hover:border-border'
      )}
    >
      <PeopleThumbnailCarousel
        thumbnails={person.thumbnails}
        itemClassName={THUMBNAIL_ITEM_WIDTH}
        maturityNameById={maturityNameById}
        hasMore={person.contentCount > person.thumbnails.length}
        onThumbnailClick={onThumbnailClick}
        onMoreClick={onClick}
      />
      <div className='flex items-center gap-3'>
        <PeopleAvatar
          kind={kind}
          id={person.id}
          name={person.name}
          iconPath={person.iconPath}
          imageUrl={person.imageUrl}
          className='h-10 w-10 rounded-full text-sm'
        />
        <div className='min-w-0 flex-1'>
          <p className='truncate text-sm font-semibold'>{person.name}</p>
          <p className='truncate text-xs text-muted-foreground'>
            {person.distinguishingText ? `${person.distinguishingText}・` : ''}
            {person.contentCount}件
          </p>
        </div>
        {onToggleFavorite && (
          <FavoriteStarButton isFavorite={person.isFavorite ?? false} onToggle={onToggleFavorite} />
        )}
      </div>
    </div>
  );
}
