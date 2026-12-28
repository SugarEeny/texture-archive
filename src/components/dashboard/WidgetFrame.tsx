import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';
import type { BoxStyle } from '@/types/dashboard';
import { resolveBoxStyle } from './boxStyle';

/**
 * 編集中の「掴める」見た目。react-grid-layout に `dragConfig.handle` を渡すのをやめ、
 * 箱のどこを掴んでもドラッグできるようにしたので、つまみの代わりに箱全体へこれを当てる。
 * touch-none が無いと、掴んだ指の動きをブラウザのスクロールに取られる。
 */
const GRABBABLE = 'cursor-grab touch-none active:cursor-grabbing';

export interface WidgetFrameProps {
  box: BoxStyle;
  /** 編集モード中か。false のときは選択枠も掴める見た目も出さない */
  isEditing?: boolean;
  isSelected?: boolean;
  /** グループ見出し。省略時は見出し行を描かない */
  title?: string;
  /**
   * 箱の役割。**中身の扱いと選択枠の描き分けが両方これ1つで決まる**:
   * group は中身が「内側グリッド（＝更に WidgetFrame が並ぶ）」なので編集中も操作を通し、
   * 枠は破線で描いて入れ子の内側（実線）と見分けられるようにする。
   */
  kind?: 'group' | 'widget';
  className?: string;
  children: ReactNode;
}

/**
 * 選択の強調は**中身の上に重ねた絶対配置のオーバーレイ**で描く。
 *
 * - `border` を箱そのものに当てないのは、BoxStyle 側の枠線設定と同じプロパティを奪い合ううえ、
 *   枠なし設定の箱では選択した瞬間に 1px 分だけ内容がずれてしまうため。
 * - `outline` で箱に直接描いていた時期があるが、背景を持つ作品カードが枠の上に重なって
 *   選択中なのか分からなくなった（outline は中身より後ろに塗られる）。
 *   絶対配置＋`inset-0` なら**レイアウトに一切影響せず**、中身より前面に出せる。
 * - オーバーレイは必ず `pointer-events-none`。ここでクリックを吸うと選択もドラッグも死ぬ。
 */
const OUTLINE_BASE =
  'pointer-events-none absolute inset-0 z-20 rounded-[inherit] border-2 border-transparent';
/** 非選択時は hover で薄く出す。オーバーレイ自身は hover を受け取れないので親の group hover を使う */
const OUTLINE_HOVER = 'border-dashed group-hover/frame:border-muted-foreground/50';

/** グループとウィジェットが共有する箱。グリッドアイテムを満たし、見た目と選択操作だけを担う */
export function WidgetFrame({
  box,
  isEditing = false,
  isSelected = false,
  title,
  kind = 'widget',
  className,
  children
}: WidgetFrameProps) {
  const resolved = resolveBoxStyle(box);

  return (
    <div
      className={cn(
        'group/frame relative flex h-full w-full flex-col',
        // 編集中は箱そのものが掴み手。つまみを探させず、どこを掴んでも動かせることをカーソルで示す
        isEditing && GRABBABLE,
        resolved.className,
        className
      )}
      style={resolved.style}
    >
      {title && (
        <div className='truncate px-2 pt-1.5 text-xs font-semibold text-muted-foreground'>
          {title}
        </div>
      )}
      <div
        className={cn(
          'min-h-0 flex-1',
          // 編集中に作品リンクを踏むと詳細ページへ飛んでしまう。中身ごと操作を止め、
          // クリックとドラッグ開始は必ず箱（＝選択とグリッドアイテム）にだけ届かせる
          isEditing && kind === 'widget' && 'pointer-events-none'
        )}
      >
        {children}
      </div>
      {isEditing && (
        <div
          data-testid='widget-frame-outline'
          aria-hidden
          className={cn(
            OUTLINE_BASE,
            isSelected
              ? kind === 'group'
                ? 'border-dashed border-primary'
                : 'border-primary'
              : OUTLINE_HOVER
          )}
        />
      )}
    </div>
  );
}
