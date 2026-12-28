import { ChevronRight } from 'lucide-react';
import { Item, ItemContent } from '@/components/ui/item';
import { cn } from '@/lib/utils';

interface Props {
  /**
   * 行頭にそのまま置く要素（アイコン・バナー等）。**ItemMedia で包まない**: image 型は
   * `size-10 overflow-hidden [&_img]:object-cover` が付き、中の `object-contain` を負かして正方形 40px 以外の枠
   * （横長バナー・縦横比の違うアイコン）を切る。行頭の寸法・地・overflow は呼び出し側の素の div が持つ
   * （28px のアイコン枠は `MasterRowIcon`）
   */
  leading?: React.ReactNode;
  /** 行（Item）へ足すクラス。既定（見込み高さ 44px 等）は同じ種類なら上書きされる */
  className?: string;
  /** 本文（ItemContent）へ足すクラス */
  contentClassName?: string;
  /** 行を押したとき（編集ダイアログを開く）。編集・削除などの操作はダイアログの中に置く */
  onOpen: () => void;
  children: React.ReactNode;
}

/**
 * マスタ一覧の 1 行。行全体が 1 つのボタンで、押すと編集ダイアログを開く。
 * `div[role=listitem]` の中に `Item asChild` の `<button>` を置く
 * （button 自身を listitem にすると button の role が消える）。Enter / Space / フォーカスはブラウザ標準。
 * - h-full: grid が同じ行の高さにそろえるのは外側の listitem だけなので、枠線のある button を
 *   セルいっぱいに伸ばす（無いと片方にだけ別名の行があるとき、左右のカードの高さがずれる）
 * - content-visibility は button 側に置く（wrapper だと paint containment が子の focus outline を切る）
 * - contain-intrinsic-size は**中身（content box）の高さ**で書く。未描画の行は p-4 と枠線（計 34px）を
 *   上乗せした高さで場所を取るので、行全体の高さを書くと実物より 34px 高くなる（2 行の行 = 78px → 44px）
 * - フォーカス outline は data-slot='item' に効く index.css の `[data-slot]:focus-visible`。
 *   一覧のスクロール容器が切らないよう MasterItemList 側が余白を持つ
 */
export function MasterItem({ leading, className, contentClassName, onOpen, children }: Props) {
  return (
    // min-w-0: grid の子は既定 min-width:auto で、長い名前が列幅を押し広げるのを防ぐ
    <div role='listitem' className='min-w-0'>
      <Item
        asChild
        variant='outline'
        className={cn(
          'group h-full w-full cursor-pointer flex-nowrap text-left hover:bg-accent',
          '[content-visibility:auto] [contain-intrinsic-size:auto_44px]',
          className
        )}
      >
        <button type='button' aria-haspopup='dialog' onClick={onOpen}>
          {leading}
          <ItemContent className={cn('min-w-0', contentClassName)}>{children}</ItemContent>
          <ChevronRight
            aria-hidden='true'
            size={16}
            className='shrink-0 text-muted-foreground group-hover:text-foreground'
          />
        </button>
      </Item>
    </div>
  );
}
