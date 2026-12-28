import { ContentTagList } from './ContentCardPreview/ContentTagList';
import { CreatorTagList } from './ContentCardPreview/CreatorTagList';
import { ThumbnailArea } from './ContentCardPreview/ThumbnailArea';
import { TitleBlock } from './ContentCardPreview/TitleBlock';
import { useThumbnailDrop } from './ContentCardPreview/useThumbnailDrop';
import { ContentMetaSidebar } from './ContentMetaSidebar';

interface Creator {
  name: string;
  role?: string;
}

interface Tag {
  name: string;
  category?: string;
}

interface Props {
  title: string;
  contentTypeId?: string;
  contentTypeName?: string;
  maturityRatingName?: string;
  score: number | null;
  thumbnailPreview: string;
  seriesName?: string;
  publisherName?: string;
  creators: Creator[];
  tags: Tag[];
  onSetThumbnail: (file: File, previewUrl: string) => void;
  onClearThumbnail: () => void;
  thumbnailModified?: boolean;
  onResetThumbnail?: () => void;
  platformName?: string;
  price?: number | string | null;
  currency?: string;
  subscriptionTier?: string;
  addedAt?: string | null;
  onOpenFileList?: () => void;
}

export function ContentCardPreview({
  title,
  contentTypeId,
  contentTypeName,
  maturityRatingName,
  score,
  thumbnailPreview,
  seriesName,
  publisherName,
  creators,
  tags,
  onSetThumbnail,
  onClearThumbnail,
  thumbnailModified,
  onResetThumbnail,
  platformName,
  price,
  currency,
  subscriptionTier,
  addedAt,
  onOpenFileList
}: Props) {
  const { isDragging, inputRef, dragHandlers, handleFileChange, openFilePicker } =
    useThumbnailDrop(onSetThumbnail);
  const isEmpty =
    !title && !publisherName && !seriesName && creators.length === 0 && tags.length === 0;

  return (
    <article className='rounded-xl bg-card overflow-hidden shadow-raised'>
      <ThumbnailArea
        title={title}
        thumbnailPreview={thumbnailPreview}
        contentTypeId={contentTypeId}
        contentTypeName={contentTypeName}
        maturityRatingName={maturityRatingName}
        thumbnailModified={thumbnailModified}
        onClearThumbnail={onClearThumbnail}
        onResetThumbnail={onResetThumbnail}
        isDragging={isDragging}
        inputRef={inputRef}
        dragHandlers={dragHandlers}
        onFileChange={handleFileChange}
        onOpenPicker={openFilePicker}
        onOpenFileList={onOpenFileList}
      />

      <div className='relative flex gap-3 p-3'>
        {isEmpty && (
          <div className='absolute inset-0 flex items-center justify-center pointer-events-none'>
            <p className='text-xs text-muted-foreground'>ここに作品のプレビューが表示されます</p>
          </div>
        )}

        <div className='flex flex-col gap-1 min-w-0 flex-1'>
          <TitleBlock
            title={title}
            seriesName={seriesName}
            publisherName={publisherName}
            isEmpty={isEmpty}
          />
          <CreatorTagList creators={creators} />
          <ContentTagList tags={tags} />
        </div>

        {!isEmpty && (
          <ContentMetaSidebar
            platformName={platformName}
            price={price}
            currency={currency}
            subscriptionTier={subscriptionTier}
            score={score}
            addedAt={addedAt}
          />
        )}
      </div>
    </article>
  );
}
