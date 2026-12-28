import { useEffect, useEffectEvent, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { SlidersHorizontal } from 'lucide-react';
import { Button } from '../ui/button';
import { ContentsControlDrawer } from './ContentsControlDrawer';
import { prefetchControlSections } from './control/controlSectionsLoader';
import { useOutsideClickCapture } from '../../hooks/useOutsideClickCapture';
import { useFilterState } from '../../hooks/useFilterState';
import { useSortState } from '../../hooks/useSortState';
import { useActiveCustomView } from '../../hooks/useActiveCustomView';
import {
  subscribeContentsListTotalCount,
  getContentsListTotalCount
} from '../../utils/contentsListTotalCountStore';

/**
 * 作品一覧の「表示・絞り込み」統合ドロワーの開閉ボタン。
 *
 * 2026-08 の設計変更で、フィルター / 並び替え / 表示設定の3つに分かれていた入口をここ1つに統合した。
 *
 * ドットは「いま全件を見ていない」＝絞り込み or 並び替えが効いていることだけを表す。
 * 表示設定（列数・余白など）は好みの見た目であり、既定と違う状態が常態になるため対象外
 * （含めるとドットが点きっぱなしになり情報を失う）。検索語も絞り込み条件ではないので対象外。
 *
 * カスタムビューを開いている間はドットの意味が「未保存の変更あり」へ切り替わる。ビューでは
 * 絞り込みが効いているのが常態なので、そのままの意味では点きっぱなしになり同じ理由で情報を失う。
 *
 * 外側クリックは capture フェーズで握り潰すため、ドロワーを開いている間に背後のカードを押しても
 * 詳細ページへ遷移しない（まずドロワーが閉じるだけ）。
 */
export function ContentsControlButton() {
  const [open, setOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const { activeFilterCount } = useFilterState();
  const { sortCount } = useSortState();
  const totalCount = useSyncExternalStore(
    subscribeContentsListTotalCount,
    getContentsListTotalCount
  );

  const { activeView, isDirty } = useActiveCustomView();

  const hasActiveConditions = activeView ? isDirty : activeFilterCount > 0 || sortCount > 0;
  const dotLabel = activeView ? '（未保存の変更あり）' : '（絞り込み中）';

  const close = () => setOpen(false);

  const toggleOpen = () => {
    setOpen((prev) => !prev);
  };

  useOutsideClickCapture(panelRef, open, close);

  const onKeyDown = useEffectEvent((e: KeyboardEvent) => {
    if (e.key === 'Escape') close();
  });

  useEffect(() => {
    if (!open) return;
    const listener = (e: KeyboardEvent) => onKeyDown(e);
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, [open]);

  return (
    <>
      <Button
        type='button'
        variant='secondary'
        size='sm'
        className='relative h-9 shrink-0 gap-1.5 rounded-xl px-2 lg:px-3'
        aria-label={hasActiveConditions ? `表示・絞り込み${dotLabel}` : '表示・絞り込み'}
        aria-expanded={open}
        onClick={toggleOpen}
        onPointerEnter={prefetchControlSections}
        onPointerDown={prefetchControlSections}
      >
        <SlidersHorizontal size={14} />
        <span className='hidden lg:inline'>表示・絞り込み</span>
        {hasActiveConditions && (
          <span className='absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-primary' />
        )}
      </Button>
      {open &&
        createPortal(
          // ヘッダーが containing block を作っても位置がずれないよう body へ portal する
          <ContentsControlDrawer
            panelRef={panelRef}
            onClose={close}
            totalCount={totalCount ?? undefined}
          />,
          document.body
        )}
    </>
  );
}
