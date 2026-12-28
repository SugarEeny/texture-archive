import { AdultTag } from '@/components/common/AdultTag';
import { TagImage } from './TagImage';
import type { TagOverviewItem } from '@/services/api';

interface Props {
  tag: TagOverviewItem;
  /** カテゴリ名。カテゴリ無しは null（「未分類」と出す） */
  categoryName: string | null;
  onClick: () => void;
}

/** タグ一覧のカード: 正方形のタグ画像 + タグ名 + 「カテゴリ名 N 作品」（全角スペース区切り） */
export function TagCard({ tag, categoryName, onClick }: Props) {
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
      className='flex cursor-pointer flex-col gap-2 rounded-xl border border-border bg-card p-3 text-left transition-colors hover:bg-accent'
    >
      <TagImage tagId={tag.id} iconPath={tag.iconPath} className='w-full' />
      <div className='min-w-0'>
        <div className='flex min-w-0 items-center gap-2'>
          <p className='truncate text-sm font-semibold'>{tag.title}</p>
          {tag.adult && <AdultTag />}
        </div>
        <p className='truncate text-xs text-muted-foreground'>
          {categoryName ?? '未分類'}
          {'　'}
          {tag.contentCount} 作品
        </p>
      </div>
    </div>
  );
}
