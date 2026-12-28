import React, { useState } from 'react';
import { Content } from '../../types/ui';
import { ContentRowShell } from './ContentRowShell';
import { RowThumbnail } from './RowThumbnail';
import { ThumbnailBadges } from './ThumbnailBadges';
import { NewContentBadge } from './NewContentBadge';
import type { SelectionProps } from './useContentCardActions';

interface ContentGalleryCellProps {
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
 * 詳細ページの作品一覧「ギャラリー」表示の 1 セル。タグ一覧のカード（TagCard）と同じ見た目で、
 * 枠付きカード + 1:1 サムネ（cover）+ 下にタイトル。サムネ左上に種別 / 年齢バッジ、右上に★。進捗バーは持たない。
 * 選択・右クリックメニュー・長押し拡大・クリックで詳細遷移は ContentRowShell（variant='card'）から継承する。
 */
function ContentGalleryCellInner({
  product,
  maturityName,
  selection,
  onDelete,
  onRestore,
  onPermanentDelete,
  onShowVariants,
  onDownload
}: ContentGalleryCellProps) {
  const [imgError, setImgError] = useState(false);

  return (
    <ContentRowShell
      product={product}
      selection={selection}
      onDelete={onDelete}
      onRestore={onRestore}
      onPermanentDelete={onPermanentDelete}
      onShowVariants={onShowVariants}
      onDownload={onDownload}
      variant='card'
    >
      <div className='relative w-full'>
        <RowThumbnail
          product={product}
          imgError={imgError}
          onImgError={() => setImgError(true)}
          className='w-full aspect-square rounded-lg'
          // タイトルは常に下の行に出るので、サムネ無しのプレースホルダーには重ねて出さない
          iconSize={40}
        />
        <NewContentBadge item={product} tone='on-art' className='absolute bottom-1.5 left-1.5' />
        <ThumbnailBadges
          contentTypeId={product.type}
          maturityId={product.maturity}
          maturityName={maturityName}
          className='absolute top-1.5 left-1.5'
        />
      </div>
      <p className='truncate text-sm font-semibold'>{product.title}</p>
    </ContentRowShell>
  );
}

const ContentGalleryCell = React.memo(ContentGalleryCellInner, (prev, next) => {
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

export default ContentGalleryCell;
