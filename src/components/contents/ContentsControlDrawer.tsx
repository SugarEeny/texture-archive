import { Suspense, lazy, type RefObject } from 'react';
import { X } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { Button } from '../ui/button';
import { useFilterState, FILTER_PARAM_KEYS } from '../../hooks/useFilterState';
import { useSortState } from '../../hooks/useSortState';
import { loadControlSections } from './control/controlSectionsLoader';
import { ControlFooter } from './control/ControlFooter';

const ControlSections = lazy(() => loadControlSections().then((C) => ({ default: C })));

interface Props {
  panelRef: RefObject<HTMLDivElement | null>;
  onClose: () => void;
  /** 現在の条件に一致する総件数。取得前は undefined */
  totalCount?: number;
}

/**
 * 作品一覧の「表示・絞り込み」統合ドロワー。
 *
 * 2026-08 の設計変更で、フィルター / 並び替えのモーダルと表示設定ドロワーをここに統合した。
 * 操作は下書きを挟まず即座に URL（フィルタ・ソート）または contentsViewStore（表示設定）へ
 * 確定するため、「適用」「キャンセル」の概念を持たない。✕ / Esc / 外側クリックは確認なしで閉じる
 * （失うものが無いため）。
 *
 * 非モーダル（オーバーレイ・フォーカストラップなし）なのは、背後のグリッドが常に見えていて
 * 結果を見ながら条件を変えられることがこの UI の目的そのものだから。UnifiedModal 規約は
 * モーダルが対象なのでここは対象外。
 *
 * PC では画面右端の縦長パネルにし、幅は画面幅に応じて広げる（絞り込み項目が多く、
 * 384px 固定では窮屈なため）。SP はボトムシート。
 * 状態は「開いている / 閉じている」の2つだけ（最小化は 2026-08 に廃止）。
 */
export function ContentsControlDrawer({ panelRef, onClose, totalCount }: Props) {
  const { activeFilterCount } = useFilterState();
  const { sortCount } = useSortState();
  const [, setSearchParams] = useSearchParams();

  const hasActiveConditions = activeFilterCount > 0 || sortCount > 0;

  // clearFilter() と clearSort() を続けて呼ぶと、setSearchParams の関数更新が同一タックでは
  // 合成されず後勝ちになる（片方しか消えない）。1回の更新でまとめて消す。
  const handleClearAll = () => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        [...FILTER_PARAM_KEYS, 'sort'].forEach((key) => next.delete(key));
        return next;
      },
      { replace: true }
    );
  };

  return (
    <div
      ref={panelRef}
      role='dialog'
      aria-label='表示・絞り込み'
      className='fixed inset-x-0 bottom-0 z-40 flex flex-col rounded-t-xl border-t border-border bg-card shadow-overlay sm:inset-x-auto sm:top-20 sm:right-4 sm:bottom-4 sm:w-96 sm:rounded-xl sm:border lg:w-110 xl:w-130'
      style={{ paddingBottom: 'calc(0.75rem + env(safe-area-inset-bottom))' }}
    >
      <div
        data-testid='contents-control-drawer-header'
        className='flex shrink-0 items-center gap-2 px-4 py-3'
      >
        <p className='flex min-w-0 flex-1 items-center gap-2 text-sm font-semibold text-foreground'>
          表示・絞り込み
          {totalCount != null && (
            <span className='shrink-0 text-xs font-normal text-muted-foreground'>
              {totalCount}件
            </span>
          )}
        </p>
        {hasActiveConditions && (
          <Button
            type='button'
            variant='ghost'
            size='sm'
            className='shrink-0 text-xs text-muted-foreground'
            onClick={handleClearAll}
          >
            すべてクリア
          </Button>
        )}
        <Button type='button' variant='ghost' size='icon' aria-label='閉じる' onClick={onClose}>
          <X className='h-4 w-4' />
        </Button>
      </div>

      {/* スクロールは ControlSections の TabsContent 側が持つ（タブバーを流さないため、
          本体はスクロールさせずに flex で高さだけ与える） */}
      <div className='flex h-[60vh] min-h-0 flex-col overflow-hidden pb-2 sm:h-auto sm:flex-1'>
        <Suspense fallback={<div className='h-40' />}>
          <ControlSections />
        </Suspense>
      </div>

      <ControlFooter />
    </div>
  );
}
