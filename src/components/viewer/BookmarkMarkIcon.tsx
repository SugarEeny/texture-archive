import { Bookmark, BookmarkPlus } from 'lucide-react';
import type { BookmarkMarkState } from './bookmarkMark';

interface Props {
  mark: BookmarkMarkState;
}

/** ブックマーク状態（none/full/partial）に応じてアイコンを描き分けるコンポーネント。 */
export function BookmarkMarkIcon({ mark }: Props) {
  if (mark.kind === 'full') {
    return (
      <Bookmark data-testid='bookmark-icon-filled' className='size-5 fill-primary text-primary' />
    );
  }

  if (mark.kind === 'partial') {
    return (
      <span className='relative inline-flex'>
        <BookmarkPlus className='size-5' />
        {mark.topLeft && (
          <span
            data-testid='bookmark-dot-top-left'
            className='absolute -left-1 -top-1 size-1.5 rounded-full bg-primary'
          />
        )}
        {mark.topRight && (
          <span
            data-testid='bookmark-dot-top-right'
            className='absolute -right-1 -top-1 size-1.5 rounded-full bg-primary'
          />
        )}
      </span>
    );
  }

  // kind === 'none'
  return <BookmarkPlus className='size-5' />;
}
