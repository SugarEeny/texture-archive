import { useRef } from 'react';
import { cn } from '@/lib/utils';
import { ContentTypePlaceholder } from '../ContentTypePlaceholder';
import { ThumbnailBadges } from './ThumbnailBadges';
import { ThumbnailOverlay } from './ThumbnailOverlay';
import type { DragHandlers } from './useThumbnailDrop';
import { useThumbnailTapReveal } from './useThumbnailTapReveal';

interface Props {
  title: string;
  thumbnailPreview: string;
  contentTypeId?: string;
  contentTypeName?: string;
  maturityRatingName?: string;
  thumbnailModified?: boolean;
  onClearThumbnail: () => void;
  onResetThumbnail?: () => void;
  isDragging: boolean;
  inputRef: React.RefObject<HTMLInputElement | null>;
  dragHandlers: DragHandlers;
  onFileChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onOpenPicker: () => void;
  onOpenFileList?: () => void;
}

export function ThumbnailArea({
  title,
  thumbnailPreview,
  contentTypeId,
  contentTypeName,
  maturityRatingName,
  thumbnailModified,
  onClearThumbnail,
  onResetThumbnail,
  isDragging,
  inputRef,
  dragHandlers,
  onFileChange,
  onOpenPicker,
  onOpenFileList
}: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  const { revealed, dismiss, handleAreaClick } = useThumbnailTapReveal(rootRef);
  // 有効タイルの操作のあとは閉じる（無効タイルは何もしない）
  const withDismiss = (fn: () => void) => () => {
    fn();
    dismiss();
  };

  return (
    <div
      ref={rootRef}
      data-revealed={revealed}
      data-testid='thumbnail-area'
      className={cn(
        'group/thumb relative aspect-video bg-muted overflow-hidden flex items-center justify-center cursor-pointer',
        // 親が overflow-hidden なのでリングは作品画像の縁に乗る。テーマ追従の --warning は
        // ライト(#b44a00)が暗い絵の上で沈むため、固定色の on-art を使う（§1.5）
        thumbnailModified && 'ring-2 ring-on-art-warning'
      )}
      onClick={() => handleAreaClick(onOpenPicker)}
      {...dragHandlers}
    >
      {/* isDragging 中は子要素への drag イベント到達を防ぎ、ガタつきを防止（contents でレイアウト透過） */}
      <div className={cn('contents', isDragging && 'pointer-events-none')}>
        {thumbnailPreview ? (
          <img src={thumbnailPreview} alt={title} className='w-full h-full object-cover' />
        ) : (
          // ホバー中・ドラッグ中は膜のタイルと重なるので隠す
          <span
            className={cn(
              'transition-opacity duration-200 group-hover/thumb:opacity-0',
              (isDragging || revealed) && 'opacity-0'
            )}
          >
            <ContentTypePlaceholder contentTypeId={contentTypeId} iconSize={52} />
          </span>
        )}
        <ThumbnailOverlay
          isDragging={isDragging}
          hasThumbnail={!!thumbnailPreview}
          thumbnailModified={thumbnailModified}
          onOpenPicker={withDismiss(onOpenPicker)}
          onOpenFileList={onOpenFileList && withDismiss(onOpenFileList)}
          onResetThumbnail={onResetThumbnail && withDismiss(onResetThumbnail)}
          onClearThumbnail={withDismiss(onClearThumbnail)}
        />
      </div>

      <ThumbnailBadges contentTypeName={contentTypeName} maturityRatingName={maturityRatingName} />

      <input
        ref={inputRef}
        type='file'
        accept='image/*'
        className='hidden'
        onChange={onFileChange}
        onClick={(e) => e.stopPropagation()}
      />
    </div>
  );
}
