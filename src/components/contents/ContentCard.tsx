import React, { useState } from 'react';
import { Content } from '../../types/ui';
import { CardOverlayBadge } from './CardOverlayBadge';
import { ContentCardInfo } from './ContentCardInfo';
import { ContentCardMeta } from './ContentCardMeta';
import { CardThumbnail } from './CardThumbnail';
import { ContextMenu, ContextMenuTrigger } from '../ui/context-menu';
import { ContentCardMenuContent } from './ContentCardMenu';
import { cn } from '../../lib/utils';
import { useContentCardActions, type SelectionProps } from './useContentCardActions';

export type { SelectionProps } from './useContentCardActions';

type Variant = 'default' | 'compact';

/** selection なしで描画されるとき用。参照を安定させるためコンポーネント外に置く */
const noop = () => {};

interface ContentCardProps {
  product: Content;
  variant?: Variant;
  maturityName?: string;
  selection?: SelectionProps;
  onDelete?: (id: number, title: string) => void;
  onRestore?: (id: number) => void;
  onPermanentDelete?: (id: number, title: string) => void;
  onShowVariants?: (product: Content) => void;
  onDownload?: (product: Content) => void;
}

function ContentCardInner({
  product,
  variant = 'default',
  maturityName,
  selection,
  onDelete,
  onRestore,
  onPermanentDelete,
  onShowVariants,
  onDownload
}: ContentCardProps) {
  const [imgError, setImgError] = useState(false);
  // 直前に右クリックされたトラック（TrackList の行）。メニューを閉じたらクリア
  const [ctxTrackIndex, setCtxTrackIndex] = useState<number | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const a = useContentCardActions(product, selection);

  const handleMenuOpenChange = (open: boolean) => {
    a.handleContextMenuOpen(open);
    setMenuOpen(open);
    if (!open) setCtxTrackIndex(null);
  };

  // 削除確認モーダル（Radix Dialog）はシールド解除より先にマウントされ得るため、
  // 開く前に必ず解除する（さもないと Dialog が body の 'none' を元値として記憶し、
  // 閉じた時に 'none' へ「復元」されて全クリック不能になる）
  const handleDelete = onDelete
    ? (id: number, title: string) => {
        a.releaseMenuShield();
        onDelete(id, title);
      }
    : undefined;

  // 完全削除も確認モーダルを開くので削除と同じくシールドを先に解放する
  const handlePermanentDelete = onPermanentDelete
    ? (id: number, title: string) => {
        a.releaseMenuShield();
        onPermanentDelete(id, title);
      }
    : undefined;

  // variantGroup は子バリアントが無ければ空配列、有れば「本体 + バリアント」が入る
  // （CardThumbnail のカルーセル表示条件と同じ）。削除と同様にシールド解除を先に行う
  const handleShowVariants =
    onShowVariants && (product.variantGroup?.length ?? 0) > 1
      ? () => {
          a.releaseMenuShield();
          onShowVariants(product);
        }
      : undefined;

  // ゴミ箱では onDownload が渡らないので、そのまま導線が消える
  const handleDownload = onDownload
    ? () => {
        a.releaseMenuShield();
        onDownload(product);
      }
    : undefined;

  return (
    /* Radix ContextMenu の modal(既定true) は開いた瞬間に hideOthers/RemoveScroll/
       disableOutsidePointerEvents を useEffect 内で同期実行し、初回ペイント直後の
       メインスレッドを150〜250ms占有してエントランスアニメーションが固まる（計測で確認済み）。
       カードメニューにモーダル封じ込めは不要なため modal={false} で無効化する。 */
    <ContextMenu onOpenChange={handleMenuOpenChange} modal={false}>
      <ContextMenuTrigger asChild>
        <article
          className={cn(
            // 面は「1px の枠 + 面色」で分ける。影は既定で持たず、ホバー時だけ raised へ上げる
            // （docs/design_system.md §5）。ダークでは影が見えないので面色が代わりを務める
            'group relative rounded-xl border border-border bg-card overflow-hidden cursor-pointer',
            'select-none [-webkit-touch-callout:none]',
            // ホバーに半透明を使わない。下地が変わると見え方が変わり、
            // カードの上とサイドバーの上で別の色に見える（§6）
            'hover:bg-accent hover:shadow-raised transition-[background-color,box-shadow,transform] ease-out [transition-duration:var(--lp-dur,150ms)] motion-reduce:transition-none',
            a.isSelected && 'border-primary outline-2 -outline-offset-2 outline-primary'
          )}
          style={a.longPress.style}
          onClick={a.handleClick}
          // capture 段でクリア → トラック行上ならバブル段の onTrackContextMenu が再セットする
          // （トラック外の右クリックに前回のトラック項目が残るのを防ぐ）
          onContextMenuCapture={() => setCtxTrackIndex(null)}
          {...a.longPress.pointerHandlers}
        >
          <CardThumbnail
            product={product}
            maturityName={maturityName}
            imgError={imgError}
            onImgError={() => setImgError(true)}
            onClick={a.handleThumbnailClick}
            {...a.seekProps}
            onSelectIntent={a.handleSelectIntent}
            onTrackContextMenu={setCtxTrackIndex}
            menuOpen={menuOpen}
          />

          {/* 右上スロット: 選択チェックバッジ or お気に入り★（排他）。
              3点メニューはコンテキストメニューと重複のため廃止 */}
          <CardOverlayBadge contentId={product.id} isSelected={a.isSelected} />

          {/* テキスト情報 */}
          {variant === 'default' ? (
            <div className='flex gap-3 p-3'>
              <div className='flex-1 min-w-0'>
                <ContentCardInfo product={product} />
              </div>
              <ContentCardMeta product={product} isTrash={a.isTrash} />
            </div>
          ) : (
            <p className='p-2 text-xs font-medium truncate'>{product.title}</p>
          )}
        </article>
      </ContextMenuTrigger>
      <ContentCardMenuContent
        product={product}
        scope={a.isTrash ? 'trash' : 'contents'}
        onNavigate={a.onNavigate}
        onEdit={a.onEdit}
        onAddToSelection={selection ? selection.onAddToSelection : noop}
        onDelete={handleDelete}
        onRestore={onRestore}
        onPermanentDelete={handlePermanentDelete}
        onShowVariants={handleShowVariants}
        onDownload={handleDownload}
        ctxTrackIndex={ctxTrackIndex}
        onReleaseMenuShield={a.releaseMenuShield}
      />
    </ContextMenu>
  );
}

const ContentCard = React.memo(ContentCardInner, (prev, next) => {
  if (prev.product !== next.product) return false;
  if (prev.variant !== next.variant) return false;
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

export default ContentCard;
