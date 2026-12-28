import { Check } from 'lucide-react';
import { cn } from '../../lib/utils';
import { ContentFavoriteStarButton } from './ContentFavoriteStarButton';

/** 選択済みチェックの丸。★と同じ座標を排他で使う右上スロットと、リスト行のサムネ左上で共用する */
export function SelectedCheckBadge() {
  return (
    <div aria-label='選択済み' className='rounded-full bg-primary p-1 text-primary-foreground'>
      <Check size={14} />
    </div>
  );
}

interface Props {
  contentId: number;
  isSelected: boolean;
  /** 位置の上書き（既定 `top-1.5 right-1.5`）。内側に余白を持つ枠（card variant）でサムネの隅に合わせる用 */
  className?: string;
  /**
   * 置き方。overlay = 重ねる（既定・カード / タイル / ギャラリー）。
   * row = コンパクト行の右端に幅 32px の列として in-flow で縦中央に置く（★は面の上の配色）
   */
  placement?: 'overlay' | 'row';
}

/**
 * カード / 行 / タイルの**右上スロット**。選択チェックバッジとお気に入り★が
 * 同じ座標を排他で使う（座標をずらすより単純で、4つの表示形式すべてで同じ規則になる）。
 *
 * コンパクト行では重ねず、右端の列（placement='row'）にする。
 * リスト行はこの部品を使わず、サムネの枠の中へ★とチェックの丸を直接重ねる（ContentRow）。
 *
 * 選択モード中に★を隠しても導線は途切れない — そのときのリスト操作は
 * 右クリックメニューと一括操作バーが担う。
 *
 * ContentCard.tsx と ContentRowShell.tsx が同じ JSX を二重に持っていたのを
 * ★の追加に合わせてここへ集約した。
 */
export function CardOverlayBadge({
  contentId,
  isSelected,
  className,
  placement = 'overlay'
}: Props) {
  const isRow = placement !== 'overlay';
  return (
    <div
      data-testid={isRow ? 'row-badge-column' : undefined}
      className={cn(
        isRow ? 'flex w-8 shrink-0 justify-center self-center' : 'absolute top-1.5 right-1.5 z-10',
        className
      )}
    >
      {isSelected ? (
        <SelectedCheckBadge />
      ) : (
        <ContentFavoriteStarButton contentId={contentId} tone={isRow ? 'surface' : 'on-art'} />
      )}
    </div>
  );
}
