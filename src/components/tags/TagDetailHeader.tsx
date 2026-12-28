import { Link } from 'react-router-dom';
import { AdultTag } from '@/components/common/AdultTag';
import { TagImage } from './TagImage';

interface Props {
  id: number;
  title: string;
  iconPath: string | null;
  /** カテゴリ名。カテゴリ無しは null（「未分類」と出す） */
  categoryName: string | null;
  totalCount: number;
  parents: { id: number; title: string }[];
  aliases: string[];
  adult?: boolean;
}

/**
 * タグ個別ページのヘッダー: 64px のタグ画像 + 名前 + 「カテゴリ名（全角スペース）作品 N件」+ 親タグ（リンクチップ）+ 別名。
 * 左右の余白はページルート（FLUSH_PX_MASTER）が持ち、ここは縦の余白だけ（PeopleDetailHeader と同じ）。
 */
export function TagDetailHeader({
  id,
  title,
  iconPath,
  categoryName,
  totalCount,
  parents,
  aliases,
  adult = false
}: Props) {
  return (
    <div className='flex flex-col gap-3 py-5'>
      <div className='flex items-center gap-4'>
        <TagImage tagId={id} iconPath={iconPath} className='size-16' />
        <div className='min-w-0'>
          <div className='flex min-w-0 items-center gap-2'>
            <p className='truncate text-lg font-bold'>{title}</p>
            {adult && <AdultTag />}
          </div>
          <p className='truncate text-sm text-muted-foreground'>
            {categoryName ?? '未分類'}
            {'　'}作品 {totalCount}件
          </p>
        </div>
      </div>
      {parents.length > 0 && (
        <div className='flex flex-wrap gap-2'>
          {parents.map((p) => (
            <Link
              key={p.id}
              to={`/tags/${p.id}`}
              className='rounded-full bg-muted px-3 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent'
            >
              {p.title}
            </Link>
          ))}
        </div>
      )}
      {aliases.length > 0 && (
        <p className='text-xs text-muted-foreground'>別名: {aliases.join('、')}</p>
      )}
    </div>
  );
}
