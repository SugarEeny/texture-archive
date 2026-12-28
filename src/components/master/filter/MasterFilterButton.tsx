import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { SlidersHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useOutsideClickCapture } from '@/hooks/useOutsideClickCapture';
import { useBrowserBackDismiss } from '@/hooks/useBrowserBackDismiss';
import type { UseMasterFilterResult } from '@/hooks/useMasterFilter';
import { MasterFilterDrawer, type MasterFilterDrawerProps } from './MasterFilterDrawer';

type Props<T> = Omit<MasterFilterDrawerProps<T>, 'panelRef' | 'onClose'> &
  Pick<
    UseMasterFilterResult<T>,
    'values' | 'setValue' | 'toggleMulti' | 'clearAll' | 'activeCount'
  > & {
    /** 省略時は内部 state で開閉する。渡すと controlled になり、この値が唯一の真実になる */
    open?: boolean;
    /** controlled のとき、ボタン・Esc・× ・外側クリックの度に次の開閉状態を渡す */
    onOpenChange?: (open: boolean) => void;
  };

/**
 * マスタ管理一覧の「絞り込み」ドロワーの開閉ボタン。ページ側は `filterControl={<MasterFilterButton ... />}`
 * で差し込むだけでよい（既定は開閉状態をこのコンポーネントが自分で持つ）。
 *
 * `open` / `onOpenChange` を渡すと controlled になる（開いている間だけページ本文に余白を
 * 取りたい等、開閉をページ側でも参照したいケース向け）。その間は内部 state を使わず、
 * 実際に開くかどうかは呼び出し元が次に渡す `open` の値だけで決まる。
 *
 * 外側クリックは capture フェーズで握り潰すため、ドロワーを開いている間に背後の行を押しても
 * onClick は発火しない（作品一覧の ContentsControlButton と同じ設計）。
 */
export function MasterFilterButton<T>({
  activeCount,
  open: openProp,
  onOpenChange,
  ...drawerProps
}: Props<T>) {
  const [internalOpen, setInternalOpen] = useState(false);
  const isControlled = openProp !== undefined;
  const open = isControlled ? openProp : internalOpen;
  const panelRef = useRef<HTMLDivElement>(null);

  const setOpen = (next: boolean) => {
    if (!isControlled) setInternalOpen(next);
    onOpenChange?.(next);
  };

  const close = () => setOpen(false);
  const toggleOpen = () => setOpen(!open);

  useOutsideClickCapture(panelRef, open, close);
  // UnifiedModal ではない（非モーダル）が、SP ではボトムシートなので戻るで閉じられるようにそろえる
  useBrowserBackDismiss(open, close);

  const onKeyDown = useEffectEvent((e: KeyboardEvent) => {
    if (e.key === 'Escape') close();
  });

  useEffect(() => {
    if (!open) return;
    const listener = (e: KeyboardEvent) => onKeyDown(e);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, [open]);

  const hasActiveConditions = activeCount > 0;

  return (
    <>
      <Button
        type='button'
        variant='outline'
        size='sm'
        aria-label={hasActiveConditions ? `絞り込み（${activeCount}件適用中）` : '絞り込み'}
        aria-expanded={open}
        onClick={toggleOpen}
        className='relative h-9 shrink-0 gap-1.5 border-border bg-card text-sm'
      >
        <SlidersHorizontal size={14} />
        絞り込み
        {hasActiveConditions && (
          <span className='absolute -top-1 -right-1 h-2 w-2 rounded-full bg-primary' />
        )}
      </Button>
      {open &&
        createPortal(
          <MasterFilterDrawer
            panelRef={panelRef}
            onClose={close}
            activeCount={activeCount}
            {...drawerProps}
          />,
          document.body
        )}
    </>
  );
}
