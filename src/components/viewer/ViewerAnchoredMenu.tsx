import { useEffect, useRef, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { FLOATING_MENU_SURFACE } from './floatingMenuStyles';

interface Props {
  /** 開いているか。開閉は呼び出し側の状態が決める（この部品は state を持たない） */
  open: boolean;
  /** 外側を操作したとき。呼び出し側で閉じる */
  onDismiss: () => void;
  /** メニューを出す起点の要素（ボタンなど）。クリックの横取りはしない */
  trigger: ReactNode;
  children: ReactNode;
  /**
   * 開く向き。既定 'up'（下部コントロールから上へ）。
   * トップバーから開く場合は 'down' を渡す
   */
  placement?: 'up' | 'down';
  /** パネルに足すクラス（横並びにする等）。面の色・角丸・影は変えない */
  contentClassName?: string;
  /**
   * 配置の基準。'trigger'（既定）= ラッパに relative を付け、トリガーの真上 / 真下に出す。
   * 'container' = ラッパに relative を付けず、**最寄りの containing block** を基準にする
   * （ビューアーでは `ViewerFloatingPanel` のパネル面。`@container` は layout containment を
   * 含むので絶対配置の基準になる）。トリガーがパネル下段にあって真上に出すとパネル自身の行を
   * 隠すとき（ミニプレイヤーの再生キュー）に使う。
   * 前提: トリガーとパネル面の間に relative / transform / contain を持つ要素を挟まないこと
   * （`ViewerFloatingPanel.test.tsx` の契約テストで固定）
   */
  anchor?: 'trigger' | 'container';
  /** 横位置。'end'（既定）= 右端を揃える（right-0）/ 'start' = 左端を揃える（left-0） */
  align?: 'end' | 'start';
}

/**
 * 開いている間、メニューの外側での pointerdown / wheel を document の capture 段階で捕まえる。
 *
 * バックドロップ（下の `vs-backdrop`）は `fixed inset-0` だが、親の浮遊パネルが translate で
 * 中央寄せされているため containing block がパネルになり、画面全体を覆えない（実測でパネルの
 * 範囲だけ）。外側のタップが本体のジェスチャ（ページ送り・バー切替）に届いてしまうので、
 * 本体の pointer / wheel リスナー（要素の bubble 段階）より先に止める。
 * click は止めない（ボタンの onClick は動く。上部バーの操作は「メニューを閉じつつ動く」）。
 */
function useDismissOnOutside(
  open: boolean,
  rootRef: React.RefObject<HTMLDivElement | null>,
  onDismiss: () => void
) {
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;

  useEffect(() => {
    if (!open) return;
    const isOutside = (e: Event) =>
      !(e.target instanceof Node && rootRef.current?.contains(e.target));
    const onPointerDown = (e: PointerEvent) => {
      if (!isOutside(e)) return;
      e.stopPropagation();
      onDismissRef.current();
    };
    const onWheel = (e: WheelEvent) => {
      if (isOutside(e)) e.stopPropagation();
    };
    document.addEventListener('pointerdown', onPointerDown, { capture: true });
    document.addEventListener('wheel', onWheel, { capture: true, passive: true });
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, { capture: true });
      document.removeEventListener('wheel', onWheel, { capture: true });
    };
  }, [open, rootRef]);
}

/**
 * CSS 回転サーフェス内で正しく動作する軽量メニューの「面」。開閉状態を持たない制御された部品。
 * shadcn DropdownMenuContent（Radix Portal = body 直下）の代替で、Portal を使わず
 * absolute パネルと fixed バックドロップをサーフェス内に収めることで transform を継承し、
 * 回転後の正しい向き・位置に表示される。
 *
 * 自前で開閉を持つ従来の使い方は ViewerSelectMenu（この部品の薄いラッパ）。
 * 呼び出し側の状態機械（例: ページ情報フローの左右選択）が開閉を駆動する時はこちらを直接使う。
 */
export function ViewerAnchoredMenu({
  open,
  onDismiss,
  trigger,
  children,
  placement = 'up',
  contentClassName,
  anchor = 'trigger',
  align = 'end'
}: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  useDismissOnOutside(open, rootRef, onDismiss);
  const positionCls = placement === 'down' ? 'top-full mt-1' : 'bottom-full mb-1';
  return (
    <div ref={rootRef} className={cn('inline-flex', anchor === 'trigger' && 'relative')}>
      {trigger}
      {open && (
        <>
          {/* パネル内の他のコントロールを塞ぐ。画面全体は useDismissOnOutside が受け持つ */}
          <div data-testid='vs-backdrop' className='fixed inset-0 z-[75]' onClick={onDismiss} />
          <div
            className={cn(
              'absolute z-[80] min-w-[5rem] rounded-xl p-1 shadow-overlay backdrop-blur-[24px]',
              align === 'start' ? 'left-0' : 'right-0',
              positionCls,
              FLOATING_MENU_SURFACE,
              contentClassName
            )}
          >
            {children}
          </div>
        </>
      )}
    </div>
  );
}
