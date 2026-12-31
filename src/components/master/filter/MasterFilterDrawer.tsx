import type { RefObject } from 'react';
import { X } from 'lucide-react';
import { AppliedFilterChips } from '@/components/contents/control/AppliedFilterChips';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { UseMasterFilterResult } from '@/hooks/useMasterFilter';
import { buildSelectedChips, type SelectedChip } from '@/utils/masterFilter/masterFilterLabels';
import type { MasterFilterDef } from '@/utils/masterFilter/types';
import { MasterFilterSections } from './MasterFilterSections';

export interface MasterFilterDrawerProps<T> {
  panelRef: RefObject<HTMLDivElement | null>;
  onClose: () => void;
  defs: readonly MasterFilterDef<T>[];
  /** 現在の条件に一致する件数 / キーワード検索後の母数 */
  count: { shown: number; total: number };
}

type Props<T> = MasterFilterDrawerProps<T> &
  Pick<
    UseMasterFilterResult<T>,
    'values' | 'setValue' | 'toggleMulti' | 'clearAll' | 'activeCount'
  >;

/**
 * マスタ管理一覧の「絞り込み」ドロワー。
 *
 * 非モーダル（オーバーレイ・フォーカストラップなし）なのは、作品一覧の
 * ContentsControlDrawer と同じ理由: 背後の一覧が常に見えていて、結果を見ながら
 * 条件を変えられることがこの UI の目的そのものだから。UnifiedModal 規約はモーダルが
 * 対象なのでここは対象外。開閉・Esc・外側クリックは呼び出し元の MasterFilterButton が持つ。
 *
 * 一覧の上に重ねる。幅（lg / xl）を変えるときは masterFilterFrame.ts もそろえる。
 * PC は画面右端の縦長パネル、SP はボトムシート（配置クラスは ContentsControlDrawer を写した）。
 */
export function MasterFilterDrawer<T>({
  panelRef,
  onClose,
  defs,
  count,
  values,
  setValue,
  toggleMulti,
  clearAll,
  activeCount
}: Props<T>) {
  const chips = buildSelectedChips(defs, values);
  const removeChip = ({ filterKey, option }: SelectedChip) => {
    if (option) toggleMulti(filterKey, option.id, option.mode);
    else setValue(filterKey, null);
  };

  return (
    <div
      ref={panelRef}
      role='dialog'
      aria-label='絞り込み'
      className='fixed inset-x-0 bottom-0 z-40 flex flex-col rounded-t-xl border-t border-border bg-background shadow-overlay sm:inset-x-auto sm:top-20 sm:right-4 sm:bottom-4 sm:w-96 sm:rounded-xl sm:border lg:w-110 xl:w-130'
      style={{ paddingBottom: 'calc(0.75rem + env(safe-area-inset-bottom))' }}
    >
      <div className='flex shrink-0 items-center gap-2 px-4 py-3'>
        <p className='flex min-w-0 flex-1 items-center gap-2 text-sm font-semibold text-foreground'>
          絞り込み
          <span className='shrink-0 text-xs font-normal text-muted-foreground'>
            {count.shown}件
          </span>
        </p>
        {activeCount > 0 && (
          <Button
            type='button'
            variant='ghost'
            size='sm'
            className='shrink-0 text-xs text-muted-foreground'
            onClick={clearAll}
          >
            すべてクリア
          </Button>
        )}
        <Button type='button' variant='ghost' size='icon' aria-label='閉じる' onClick={onClose}>
          <X className='h-4 w-4' />
        </Button>
      </div>

      <AppliedFilterChips chips={chips} count={activeCount} onRemove={removeChip} />

      <div
        className={cn(
          'flex h-[60vh] min-h-0 flex-col overflow-y-auto px-4 pb-2 sm:h-auto sm:flex-1',
          // 適用中の列が下線で終わるので、見出しを離す
          chips.length > 0 && 'pt-3'
        )}
      >
        <MasterFilterSections
          defs={defs}
          values={values}
          setValue={setValue}
          toggleMulti={toggleMulti}
        />
      </div>

      <div className='flex shrink-0 items-center justify-end border-t border-border px-4 py-2.5'>
        <span className='text-xs tabular-nums text-muted-foreground'>
          {count.shown} / {count.total}件を表示中
        </span>
      </div>
    </div>
  );
}
