import { ContentTypePlaceholder } from '../common/ContentTypePlaceholder';
import { cn } from '@/lib/utils';
import { ThumbnailBadges } from '../contents/ThumbnailBadges';

export interface PeopleCardThumbnail {
  contentId: number;
  contentTypeId: string;
  thumbnailUrl: string | null;
  maturityRatingId: string | null;
}

interface Props {
  thumbnail: PeopleCardThumbnail;
  /** 名前解決済みの年齢区分（呼び出し側が useMasterData の Map から引く。無ければ null） */
  maturityName: string | null;
  /** 既定の見た目（rounded-lg 等）を上書きしたい時だけ渡す */
  className?: string;
}

/**
 * クリエイター / パブリッシャー一覧の代表サムネ1枚（1:1）。作品一覧のカードと同じ
 * ThumbnailBadges（種別＋年齢区分）を左上に重ねる。
 * カード表示・リスト表示の双方から PeopleThumbnailCarousel 経由で使う。
 */
export function PeopleThumbnailCell({ thumbnail, maturityName, className }: Props) {
  return (
    <div className={cn('relative aspect-square overflow-hidden rounded-lg bg-muted', className)}>
      {thumbnail.thumbnailUrl ? (
        <img
          src={thumbnail.thumbnailUrl}
          alt=''
          loading='lazy'
          className='h-full w-full object-cover'
        />
      ) : (
        <ContentTypePlaceholder contentTypeId={thumbnail.contentTypeId} iconSize={20} />
      )}
      <ThumbnailBadges
        contentTypeId={thumbnail.contentTypeId}
        maturityId={thumbnail.maturityRatingId ?? undefined}
        maturityName={maturityName ?? undefined}
        className='absolute top-1 left-1'
      />
    </div>
  );
}
