import { useNavigate } from 'react-router-dom';
import { TagIcon } from 'lucide-react';
import { Tag as TagType } from '../../types/ui';
import { Tag } from '../common/Tag';
import { cn } from '../../lib/utils';
import { TagImage } from '../tags/TagImage';

type TagWithCategory = TagType & { category: string | null };

interface DetailTagListProps {
  tags: TagWithCategory[];
}

/**
 * 作品タグ（リファレンス DetailB の「タグ」）。
 *
 * **見出しに件数を添える。** 30個並ぶ作品と3個の作品が同じ見出しで始まるので、
 * 折り返した先まで目で追わずに規模が分かる（クレジット以外のブロックと同じ作法）。
 *
 * タグは押すと /tags/:id へ遷移する。画像のあるタグだけ左端に 16px の画像を出し、
 * チップの高さ（22px）と色は変えない。
 */
export function DetailTagList({ tags }: DetailTagListProps) {
  const navigate = useNavigate();
  if (tags.length === 0) return null;

  return (
    <div>
      <h3 className='mb-4 flex items-center gap-2 text-base font-semibold'>
        <TagIcon className='size-4 shrink-0 text-muted-foreground' />
        タグ
        <span className='text-[11px] font-medium text-muted-foreground tabular-nums'>
          {tags.length}件
        </span>
      </h3>
      {/* 一覧カードと同じ部品を使う。ここだけ枠線付き・12px で別物に見えていた */}
      <div className='flex flex-wrap gap-1'>
        {tags.map((tag) => (
          // 押すとタグのページへ（DetailCreatorList と同じ button）。面の色は今のまま、ホバーで面を敷く
          <button
            key={tag.id}
            type='button'
            onClick={() => navigate(`/tags/${tag.id}`)}
            className='group flex rounded-full focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none'
          >
            <Tag
              className={cn(
                'transition-colors group-hover:bg-accent',
                tag.iconPath && 'gap-1.5 pl-1.5'
              )}
            >
              {tag.iconPath && (
                <TagImage tagId={tag.id} iconPath={tag.iconPath} className='size-4' />
              )}
              {tag.name}
            </Tag>
          </button>
        ))}
      </div>
    </div>
  );
}
