import React, { useState } from 'react';
import { Content } from '../../types/ui';
import { ContentRowShell } from './ContentRowShell';
import { RowThumbnail } from './RowThumbnail';
import { NewContentBadge } from './NewContentBadge';
import { getAuthorLabel } from '../../utils/contentDisplay';
import type { SelectionProps } from './useContentCardActions';

interface ContentRowCompactProps {
  product: Content;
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
 * 表示形式「コンパクト」の行。サムネ + タイトル + 作者のみ（grill-me の「サムネ＋タイトル＋作者」案）。
 * maturity バッジ・クリエータータグ・コンテンツタグは出さない（一覧性優先のため）。
 */
function ContentRowCompactInner({
  product,
  selection,
  onDelete,
  onRestore,
  onPermanentDelete,
  onShowVariants,
  onDownload
}: ContentRowCompactProps) {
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
      rowBadge='column'
    >
      <RowThumbnail
        product={product}
        imgError={imgError}
        onImgError={() => setImgError(true)}
        className='size-8'
      />
      {/* 狭い幅（行の @container が 560px 未満）ではタイトルと作者の 2 行に積む */}
      <div
        data-testid='row-compact-body'
        className='flex flex-1 min-w-0 items-center gap-2 @max-[560px]:flex-col @max-[560px]:items-start @max-[560px]:gap-0'
      >
        <div className='flex flex-1 min-w-0 items-center gap-2 @max-[560px]:w-full'>
          <p className='min-w-0 truncate text-sm font-medium'>{product.title}</p>
          <NewContentBadge item={product} tone='surface' className='shrink-0' />
        </div>
        <p
          data-testid='row-compact-author'
          className='shrink-0 text-xs text-muted-foreground @max-[560px]:w-full @max-[560px]:truncate'
        >
          {getAuthorLabel(product)}
        </p>
      </div>
    </ContentRowShell>
  );
}

const ContentRowCompact = React.memo(ContentRowCompactInner, (prev, next) => {
  if (prev.product !== next.product) return false;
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

export default ContentRowCompact;
