interface Props {
  contentTypeName?: string;
  maturityRatingName?: string;
}

export function ThumbnailBadges({ contentTypeName, maturityRatingName }: Props) {
  return (
    <div className='absolute top-1.5 left-1.5 flex gap-1'>
      {/* 配色は contents/ThumbnailBadges と揃える（作品画像の上なので固定色。§1.5） */}
      {contentTypeName && (
        <span className='rounded-sm px-1.5 py-0.5 text-[11px] leading-none font-bold uppercase bg-on-art-scrim text-on-art-fg'>
          {contentTypeName}
        </span>
      )}
      {maturityRatingName && (
        <span className='rounded-sm px-1.5 py-0.5 text-[11px] leading-none font-bold bg-on-art-scrim text-on-art-fg'>
          {maturityRatingName}
        </span>
      )}
    </div>
  );
}
