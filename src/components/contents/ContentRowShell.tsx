import { Content } from '../../types/ui';
import { CardOverlayBadge } from './CardOverlayBadge';
import { ContextMenu, ContextMenuTrigger } from '../ui/context-menu';
import { ContentCardMenuContent } from './ContentCardMenu';
import { cn } from '../../lib/utils';
import { useContentCardActions, type SelectionProps } from './useContentCardActions';

/** 行の基底レイアウト。row = リスト/コンパクト（横並び・border-b・ホバー面）、
 * tile = タイル（縦並び。面を持たない。ホバー暗転はサムネ自体に ContentTile が重ねる）。
 *
 * tile に ta-tile-radius を付けるのは選択枠（SELECTION_FRAME_CLASS）が rounded-[inherit] で
 * 角丸を引き継ぐため。article 側が角丸ゼロだと枠の直角が角丸サムネ（ContentTile の
 * ta-tile-radius）の外側を通り、枠が画像から浮いて見える。サムネと同じ --ta-tile-radius を
 * 効かせて追従させる（article は背景も border も持たないため非選択時は無害） */
const VARIANT_CLASS = {
  // @container: 行の中身が行自身の幅で切り替わる（リストの狭い幅レイアウト用。@max-[560px]:）
  row: '@container flex items-center gap-3 border-b border-border px-3 py-2 hover:bg-accent',
  tile: 'flex flex-col ta-tile-radius',
  // タグ一覧のカード（TagCard）と同じ枠・面・ホバー。選択枠は rounded-[inherit] で rounded-xl を継ぐ
  card: 'flex flex-col gap-2 rounded-xl border border-border bg-card p-3 hover:bg-accent'
} as const;

/** card variant の右上スロット位置。border 1px の内側から p-3(12px) + 6px = サムネの右上隅に合わせる */
const CARD_OVERLAY_POSITION = 'top-4.5 right-4.5';

/**
 * 選択枠。**article 自身の ring / box-shadow inset / outline では描けない**:
 *
 * - 外側の `ring-2` は要素からはみ出すため、タイル間の余白 0（tile.gapPx=0）や
 *   list/compact（gap 常に 0）では DOM 順で後ろの右隣・下段が上に重なって右辺・下辺が消える。
 *   さらに外周余白 0 だとグリッド左右端の枠が #main-scroll-container（overflow-y-auto →
 *   overflow-x も auto）に横方向で切り取られる。
 * - かといって内側に寄せる `inset-ring-2` / `outline` + 負の offset は、CSS 仕様上
 *   「背景の上・**子要素の下**」に描かれるため、サムネが article を全面カバーする
 *   タイル表示では完全に隠れる（実測で確認。docs/lessons.md）。
 *
 * そこで子要素より後ろの絶対配置オーバーレイとして重ねる（ContentTile のホバー暗転と同じ手法）。
 * 自分の領域内に収まるので余白・位置に関わらず必ず全周が見える。
 * border-radius は article から継承し、クリックは下層へ通す。
 */
const SELECTION_FRAME_CLASS =
  'pointer-events-none absolute inset-0 z-10 rounded-[inherit] border-2 border-primary';

interface Props {
  product: Content;
  selection?: SelectionProps;
  onDelete?: (id: number, title: string) => void;
  /** ゴミ箱のみ。単一の復元 */
  onRestore?: (id: number) => void;
  /** ゴミ箱のみ。単一の完全削除 */
  onPermanentDelete?: (id: number, title: string) => void;
  onShowVariants?: (product: Content) => void;
  onDownload?: (product: Content) => void;
  /** 基底レイアウト。既定 'row'（リスト/コンパクト） */
  variant?: keyof typeof VARIANT_CLASS;
  /** 行の余白・縦揃え（通常リスト/コンパクトで異なる）。cn() で基底クラスの後ろに合流させる */
  className?: string;
  /** 行（variant='row'）の右端列。'column' = ★と選択チェックの列を縦中央に置く（コンパクト）/
   * 'none' = 描かない（リストはサムネの枠の中へ自前で置く）。tile / card は常に重ねて置く */
  rowBadge?: 'column' | 'none';
  children: React.ReactNode;
}

/**
 * リスト / コンパクト行 / タイルの骨組み。ContentCard.tsx の <article> 部分と同型
 * （選択 ring・チェックバッジ・右クリックメニュー・長押し拡大は共通）だが、
 * サムネのカルーセル/シーク/トラックリストを前提にしないぶん軽量。
 * 見た目（サムネ+テキストの並び）は ContentRow / ContentRowCompact / ContentTile が children で持ち込む。
 */
export function ContentRowShell({
  product,
  selection,
  onDelete,
  onRestore,
  onPermanentDelete,
  onShowVariants,
  onDownload,
  variant = 'row',
  className,
  rowBadge = 'column',
  children
}: Props) {
  const a = useContentCardActions(product, selection);

  // 削除確認モーダルはシールド解除より先にマウントされ得るため、開く前に必ず解除する
  // （ContentCard.tsx と同じ注意点。docs/patterns.md「メニュー→モーダルの shield 解放」）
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
    // modal={false} の理由は ContentCard.tsx 参照（長押しメニューのエントランスアニメーション対策）
    <ContextMenu onOpenChange={a.handleContextMenuOpen} modal={false}>
      <ContextMenuTrigger asChild>
        <article
          className={cn(
            'group relative cursor-pointer',
            'select-none [-webkit-touch-callout:none]',
            'transition-[background-color,transform] ease-out [transition-duration:var(--lp-dur,150ms)] motion-reduce:transition-none',
            VARIANT_CLASS[variant],
            className
          )}
          style={a.longPress.style}
          onClick={a.handleClick}
          {...a.longPress.pointerHandlers}
        >
          {children}

          {/* 行: ★と選択チェックは右端の列に in-flow で置く（重ならない）。'none' はリスト（サムネ上に自前で置く） */}
          {variant === 'row' && rowBadge === 'column' && (
            <CardOverlayBadge contentId={product.id} isSelected={a.isSelected} placement='row' />
          )}

          {/* 選択枠。children より後ろに置くことでサムネの上に重なる（SELECTION_FRAME_CLASS 参照） */}
          {a.isSelected && (
            <span aria-hidden data-testid='selection-frame' className={SELECTION_FRAME_CLASS} />
          )}

          {/* 右上スロット（選択チェックバッジ or お気に入り★）。tile / card は重ねて置く。
              選択枠より後ろに置き、バッジが枠線に踏まれないようにする（行は上の列） */}
          {variant !== 'row' && (
            <CardOverlayBadge
              contentId={product.id}
              isSelected={a.isSelected}
              className={variant === 'card' ? CARD_OVERLAY_POSITION : undefined}
            />
          )}
        </article>
      </ContextMenuTrigger>
      <ContentCardMenuContent
        product={product}
        scope={a.isTrash ? 'trash' : 'contents'}
        onNavigate={a.onNavigate}
        onEdit={a.onEdit}
        onAddToSelection={selection?.onAddToSelection ?? (() => {})}
        onDelete={handleDelete}
        onRestore={onRestore}
        onPermanentDelete={handlePermanentDelete}
        onShowVariants={handleShowVariants}
        onDownload={handleDownload}
        onReleaseMenuShield={a.releaseMenuShield}
      />
    </ContextMenu>
  );
}
