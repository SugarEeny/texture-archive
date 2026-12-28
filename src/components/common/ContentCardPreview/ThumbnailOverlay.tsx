import { ImageIcon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ThumbnailTiles } from './ThumbnailTiles';

interface Props {
  isDragging: boolean;
  hasThumbnail: boolean;
  thumbnailModified?: boolean;
  onOpenPicker: () => void;
  onOpenFileList?: () => void;
  onResetThumbnail?: () => void;
  onClearThumbnail: () => void;
}

export function ThumbnailOverlay({
  isDragging,
  hasThumbnail,
  thumbnailModified,
  onOpenPicker,
  onOpenFileList,
  onResetThumbnail,
  onClearThumbnail
}: Props) {
  return (
    <div
      className={cn(
        'absolute inset-0 flex items-center justify-center transition-opacity duration-200 bg-on-art-scrim',
        isDragging
          ? 'opacity-100'
          : 'opacity-0 pointer-events-none group-hover/thumb:opacity-100 group-hover/thumb:pointer-events-auto group-data-[revealed=true]/thumb:opacity-100 group-data-[revealed=true]/thumb:pointer-events-auto'
      )}
    >
      {isDragging ? (
        <div className='flex flex-col items-center gap-1 text-on-art-fg'>
          <ImageIcon size={24} />
          <span className='text-xs font-semibold'>ここにサムネイルをドロップ</span>
        </div>
      ) : (
        <ThumbnailTiles
          hasThumbnail={hasThumbnail}
          canReset={!!thumbnailModified}
          onPickFromDevice={onOpenPicker}
          onOpenFileList={onOpenFileList}
          onReset={onResetThumbnail}
          onClear={onClearThumbnail}
        />
      )}
    </div>
  );
}
