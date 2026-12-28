import { AdultTag } from '@/components/common/AdultTag';
import { TagImage } from './TagImage';
import { PeopleThumbnailCarousel } from '../people/PeopleThumbnailCarousel';
import type { TagOverviewItem } from '@/services/api';

interface Props {
  tag: TagOverviewItem;
  categoryName: string | null;
  /** 年齢区分バッジの名前解決用（id → name） */
  maturityNameById?: Map<string, string>;
  onClick: () => void;
  onThumbnailClick: (contentId: number) => void;
}

/**
 * タグ一覧の行: 64px のタグ画像 + 名前列（固定幅）+ 代表作品サムネの帯（PeopleThumbnailCarousel 共用）。
 * 行自体は role='button' の div（サムネ側が本物の <button> のためネスト不可。PeopleGalleryCard と同じ）。
 */
export function TagRow({ tag, categoryName, maturityNameById, onClick, onThumbnailClick }: Props) {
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
      className='flex cursor-pointer items-center gap-4 rounded-lg px-2 py-3 transition-colors hover:bg-accent'
    >
      <TagImage tagId={tag.id} iconPath={tag.iconPath} className='size-16' />
      <div className='w-64 min-w-0 shrink-0'>
        <div className='flex min-w-0 items-center gap-2'>
          <p className='truncate text-base font-semibold'>{tag.title}</p>
          {tag.adult && <AdultTag />}
        </div>
        <p className='truncate text-sm text-muted-foreground'>
          {categoryName ?? '未分類'}
          {'　'}
          {tag.contentCount} 作品
        </p>
      </div>
      <PeopleThumbnailCarousel
        thumbnails={tag.thumbnails}
        itemClassName='w-40'
        maturityNameById={maturityNameById}
        hasMore={tag.contentCount > tag.thumbnails.length}
        onThumbnailClick={onThumbnailClick}
        onMoreClick={onClick}
        className='flex-1'
      />
    </div>
  );
}
