import React, { useState } from 'react';
import { Content } from '../../types/ui';
import { ContentRowShell } from './ContentRowShell';
import { SelectedCheckBadge } from './CardOverlayBadge';
import { ContentFavoriteStarButton } from './ContentFavoriteStarButton';
import { RowThumbnail } from './RowThumbnail';
import { ThumbnailBadges } from './ThumbnailBadges';
import { NewContentBadge } from './NewContentBadge';
import { ContentRowTitle } from './ContentRowTitle';
import { ContentTagRows } from './ContentTagRows';
import { ContentRowInlineMeta, ContentRowNarrowDate } from './ContentRowInlineMeta';
import { ContentCardMeta } from './ContentCardMeta';
import { useContentsListScope } from '../../hooks/useContentsListScope';
import type { SelectionProps } from './useContentCardActions';

export type { SelectionProps } from './useContentCardActions';

interface ContentRowProps {
  product: Content;
  maturityName?: string;
  selection?: SelectionProps;
  onDelete?: (id: number, title: string) => void;
  /** ゴミ箱のみ。単一の復元 */
  onRestore?: (id: number) => void;
  /** ゴミ箱のみ。単一の完全削除 */
  onPermanentDelete?: (id: number, title: string) => void;
  onShowVariants?: (product: Content) => void;
  onDownload?: (product: Content) => void;
}

/**
 * 表示形式「リスト」の行。カードと同じ情報（ContentCardInfo + ContentCardMeta）を
 * サムネの右に横並びで出す（表示設定 grill-me の「カードと同一情報」案）。
 */
function ContentRowInner({
  product,
  maturityName,
  selection,
  onDelete,
  onRestore,
  onPermanentDelete,
  onShowVariants,
  onDownload
}: ContentRowProps) {
  const [imgError, setImgError] = useState(false);
  const isTrash = useContentsListScope() === 'trash';

  return (
    <ContentRowShell
      product={product}
      selection={selection}
      onDelete={onDelete}
      onRestore={onRestore}
      onPermanentDelete={onPermanentDelete}
      onShowVariants={onShowVariants}
      onDownload={onDownload}
      className='items-stretch p-3'
      rowBadge='none'
    >
      {/* 狭い幅では本文の方が高く、サムネの下が空くので日付をそこへ置く。
          サムネは 108px（size-27）: 108 + gap 6 + 日付 14 = 行の内側 128px を埋めて日付の下の空きを無くす
          （行高 152px は不変。size-24 のままだと 8px 空く） */}
      <div className='flex shrink-0 flex-col gap-1.5'>
        {/* ★と選択チェックはサムネの隅に重ねる（ProcessingOverlay より手前の z-10）。
            ★は選択中も残し、チェックは左上に出す */}
        <div className='relative'>
          <RowThumbnail
            product={product}
            imgError={imgError}
            onImgError={() => setImgError(true)}
            className='size-28 @max-[560px]:size-27 rounded-xl'
          />
          <NewContentBadge item={product} tone='on-art' className='absolute bottom-1.5 left-1.5' />
          <div data-testid='row-thumb-star-slot' className='absolute top-1.5 right-1.5 z-10'>
            <ContentFavoriteStarButton contentId={product.id} tone='on-art' />
          </div>
          {selection?.isSelected && (
            <div data-testid='row-thumb-check-slot' className='absolute top-1.5 left-1.5 z-10'>
              <SelectedCheckBadge />
            </div>
          )}
        </div>
        <ContentRowNarrowDate product={product} isTrash={isTrash} />
      </div>
      <div className='flex flex-1 min-w-0 items-stretch gap-3'>
        <div data-testid='row-info' className='flex flex-1 min-w-0 flex-col justify-start gap-1'>
          <ThumbnailBadges
            contentTypeId={product.type}
            maturityId={product.maturity}
            maturityName={maturityName}
            overlay={false}
          />
          <ContentRowTitle product={product} />
          {/* 狭い幅ではクリエイタータグの行だけ隠し、作品タグの行は残す */}
          <ContentTagRows product={product} creatorRowClassName='@max-[560px]:hidden' />
          <ContentRowInlineMeta product={product} isTrash={isTrash} />
        </div>
        <ContentCardMeta product={product} isTrash={isTrash} className='@max-[560px]:hidden' />
      </div>
    </ContentRowShell>
  );
}

const ContentRow = React.memo(ContentRowInner, (prev, next) => {
  if (prev.product !== next.product) return false;
  if (prev.maturityName !== next.maturityName) return false;
  const ps = prev.selection;
  const ns = next.selection;
  if (!ps && !ns) return true;
  if (!ps || !ns) return false;
  return (
    ps.isSelected === ns.isSelected &&
    ps.selectionModeRef === ns.selectionModeRef &&
    ps.index === ns.index &&
    ps.onSelect === ns.onSelect &&
    ps.onAddToSelection === ns.onAddToSelection
  );
});

export default ContentRow;
