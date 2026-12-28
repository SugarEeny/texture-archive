import React, { useState } from 'react';
import { Content } from '../../types/ui';
import { ContentRowShell } from './ContentRowShell';
import { RowThumbnail } from './RowThumbnail';
import { ThumbnailBadges } from './ThumbnailBadges';
import { NewContentBadge } from './NewContentBadge';
import type { SelectionProps } from './useContentCardActions';

interface ContentTileProps {
  product: Content;
  maturityName?: string;
  /** サムネイル外側左下にタイトルを表示するか（contentsView.tile.showTitle） */
  showTitle: boolean;
  /** サムネイル内側左上にバッジを表示するか（contentsView.tile.showBadge） */
  showBadge: boolean;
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
 * 表示形式「タイル」。1:1 サムネイルを敷き詰めて眺める用途の軽量表示。
 * サムネ上の機能はリスト表示と同等に留める（進捗バー・シーク・バリアント切替は持たない。
 * クリックは詳細ページへの遷移のみ）。選択・右クリックメニュー・長押し拡大は
 * ContentRowShell（ContentCard と同じ useContentCardActions）から継承する。
 */
function ContentTileInner({
  product,
  maturityName,
  showTitle,
  showBadge,
  selection,
  onDelete,
  onRestore,
  onPermanentDelete,
  onShowVariants,
  onDownload
}: ContentTileProps) {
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
      variant='tile'
    >
      <div className='relative w-full'>
        <RowThumbnail
          product={product}
          imgError={imgError}
          onImgError={() => setImgError(true)}
          className='w-full aspect-square ta-tile-radius'
          iconSize={40}
          // タイトルを外に出さない設定のとき、サムネ無しタイル（種別アイコンのみ）が見分けつかなく
          // ならないよう、プレースホルダーのアイコン下にだけタイトルを出す（画像がある間は無視される）
          caption={showTitle ? undefined : product.title}
        />
        {/* 一律のホバー暗転（CardThumbnail と同じ扱い）。透明領域が下層のクリックを奪わないよう pointer-events-none。
            角丸はサムネと合わせないと暗転がサムネからはみ出て見える */}
        <div className='absolute inset-0 ta-tile-radius bg-black/0 group-hover:bg-black/20 transition-colors duration-200 pointer-events-none' />
        <NewContentBadge item={product} tone='on-art' className='absolute bottom-1.5 left-1.5' />
        {showBadge && (
          <ThumbnailBadges
            contentTypeId={product.type}
            maturityId={product.maturity}
            maturityName={maturityName}
            className='absolute top-1.5 left-1.5'
          />
        )}
      </div>
      {showTitle && <p className='mt-1 w-full truncate text-xs text-foreground'>{product.title}</p>}
    </ContentRowShell>
  );
}

const ContentTile = React.memo(ContentTileInner, (prev, next) => {
  if (prev.product !== next.product) return false;
  if (prev.maturityName !== next.maturityName) return false;
  if (prev.showTitle !== next.showTitle) return false;
  if (prev.showBadge !== next.showBadge) return false;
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

export default ContentTile;
