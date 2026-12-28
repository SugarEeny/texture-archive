import {
  resolveColumnCount,
  CONTENTS_VIEW_TIER_LABELS,
  type ContentsViewSize,
  type ContentsViewTier
} from '../../utils/contentsView';

interface Props {
  size: ContentsViewSize;
  /** 列数算出・カード幅計算に使う gap（px）。card は固定16px、tile はユーザー設定 */
  gapPx: number;
  containerWidth: number | null;
  tier: ContentsViewTier;
  /** プレビュー文言の単位名（「カード」「タイル」） */
  unitLabel: string;
}

/** 現在の画面幅で実際に何 px のカード/タイルになるかを示す。数値だけでは掴めないサイズ感を補う */
export function ContentsViewSizePreview({ size, gapPx, containerWidth, tier, unitLabel }: Props) {
  if (containerWidth === null || containerWidth <= 0) return null;
  const columns =
    size.mode === 'width'
      ? resolveColumnCount(containerWidth, size.width.basis, size.width.px, gapPx)
      : size.columns[tier];
  const itemWidth = Math.round((containerWidth - (columns - 1) * gapPx) / Math.max(1, columns));
  return (
    <p className='text-xs text-muted-foreground'>
      いま見ている画面（{CONTENTS_VIEW_TIER_LABELS[tier]} / 幅 {Math.round(containerWidth)}
      px）では{' '}
      <span className='font-medium text-foreground'>
        {columns}列・{unitLabel}幅 約 {itemWidth}px
      </span>{' '}
      になります
    </p>
  );
}
