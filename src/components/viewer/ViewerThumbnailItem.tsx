import { Bookmark } from 'lucide-react';
import { cn } from '@/lib/utils';
import { api } from '../../services/api';
import { ViewerThumbImage } from './ViewerThumbImage';

interface Props {
  page: number;
  contentId: number;
  isCurrent: boolean;
  hasBookmark: boolean;
  thumbFit: 'cover' | 'contain';
  onGoto: (page: number) => void;
  onClose: () => void;
}

export function ViewerThumbnailItem({
  page,
  contentId,
  isCurrent,
  hasBookmark,
  thumbFit,
  onGoto,
  onClose
}: Props) {
  return (
    <button
      type='button'
      onClick={() => {
        onGoto(page);
        onClose();
      }}
      className={cn(
        // ホバーの ring はテーマトークンで塗る。ring-white/30 だと、同じ行の
        // ring-offset-card がライトでほぼ白なので白い線が白い縁に埋もれていた（§5）
        'relative w-full aspect-square overflow-hidden rounded-xl border-2 border-transparent hover:ring-1 hover:ring-border-strong',
        isCurrent && 'ring-2 ring-primary ring-offset-2 ring-offset-card border-primary'
      )}
    >
      <ViewerThumbImage
        src={api.getContentPageUrl(contentId, page, 'thumb')}
        alt={`ページ ${page}`}
        loading='lazy'
        className='w-full h-full'
        imgClassName={`w-full h-full ${thumbFit === 'contain' ? 'object-contain' : 'object-cover'}`}
      />
      <span className='absolute bottom-1 left-1 bg-on-art-scrim text-on-art-fg text-xs rounded-sm px-1 leading-none'>
        {page}
      </span>
      {hasBookmark && (
        <div className='absolute top-1 right-1'>
          <div className='bg-on-art-scrim rounded-full p-1'>
            <Bookmark
              data-testid='bookmark-icon'
              className='w-3 h-3 text-on-art-accent fill-on-art-accent'
            />
          </div>
        </div>
      )}
    </button>
  );
}
