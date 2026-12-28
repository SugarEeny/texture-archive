import { useEffect, useState } from 'react';
import { Link2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useOpenRelatedWork, type SaveReturnPosition } from '../../hooks/viewer/useOpenRelatedWork';
import type { ContentDetail } from '../../types/ui';
import { relatedMenuEntries } from '../../utils/relatedWorks';
import { Button } from '../ui/button';
import { FLOATING_ICON } from './floatingMenuStyles';
import { ViewerAnchoredMenu } from './ViewerAnchoredMenu';
import { ViewerRelationMenuItem } from './ViewerRelationMenuItem';

interface Props {
  content: Pick<ContentDetail, 'relations' | 'nextWork'>;
  /** 上部バーが隠れたらメニューも閉じる（見えないまま開いているとキー操作が止まる） */
  visible?: boolean;
  /** 横画面 / 回転中。高さを画面の短辺に合わせる */
  compact?: boolean;
  saveReturnPosition?: SaveReturnPosition;
  onOpenChange?: (open: boolean) => void;
  triggerClassName?: string;
  /** メニューの面に足すクラス（基準の箱が画面幅いっぱいのとき右の余白を足す） */
  contentClassName?: string;
}

/**
 * 開いている間の Esc はメニューを閉じるだけにする。ビューアーの window リスナーより手前
 * （document の capture）で止める
 */
function useCloseOnEscape(open: boolean, close: () => void) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      close();
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, [open, close]);
}

/**
 * 上部バーの「関連作品」ボタンとメニュー。相手が 1 件も無ければ何も出さない。
 *
 * **Portal を使わない**（CSS 回転する面に追従させる）。位置は anchor='container' で
 * 上部バーを基準にする（ボタン基準だと狭い幅で左へはみ出す）ので、ボタンとバーの間に
 * relative / transform を持つ要素を挟まないこと。
 * 面に role='dialog' を付けるのは、開いている間のビューアーのキー操作を isDialogKeyEvent で
 * 止めるため。
 */
export function ViewerRelationMenu({
  content,
  visible = true,
  compact = false,
  saveReturnPosition,
  onOpenChange,
  triggerClassName = FLOATING_ICON,
  contentClassName
}: Props) {
  const [open, setOpen] = useState(false);
  const shown = open && visible;
  // 描画中の派生 state の更新。バーが戻ったときに勝手に開き直らないようにする
  if (open && !visible) setOpen(false);
  useEffect(() => onOpenChange?.(shown), [shown, onOpenChange]);
  const [close] = useState(() => () => setOpen(false));
  useCloseOnEscape(shown, close);
  const openWork = useOpenRelatedWork(saveReturnPosition);

  const entries = relatedMenuEntries(content.relations, content.nextWork);
  if (entries.length === 0) return null;

  return (
    <ViewerAnchoredMenu
      open={shown}
      onDismiss={close}
      placement='down'
      anchor='container'
      contentClassName={cn('w-72 max-w-full', contentClassName)}
      trigger={
        <Button
          variant='ghost'
          size='icon'
          title='関連作品'
          aria-label='関連作品'
          aria-expanded={shown}
          className={cn(
            'aria-expanded:bg-black/[0.06] dark:aria-expanded:bg-white/10',
            triggerClassName
          )}
          onClick={() => setOpen((v) => !v)}
        >
          <Link2 className='size-5' />
        </Button>
      }
    >
      <div
        role='dialog'
        aria-label='関連作品'
        data-relation-menu
        className={cn(
          'touch-pan-y overflow-y-auto overscroll-contain',
          // vh だけだと回転中（面の高さ = 画面の幅）にはみ出す
          compact ? 'max-h-[min(50vh,50vw)]' : 'max-h-[min(24rem,60vh)]'
        )}
      >
        {entries.map((entry) => (
          <ViewerRelationMenuItem
            key={entry.key}
            entry={entry}
            onOpenWork={(work) => {
              close();
              openWork(work);
            }}
            onOpenExternal={close}
          />
        ))}
      </div>
    </ViewerAnchoredMenu>
  );
}
