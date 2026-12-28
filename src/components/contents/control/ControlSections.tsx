import { useRef } from 'react';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '../../ui/tabs';
import { ControlSortSection } from './ControlSortSection';
import { ControlFilterSections } from './ControlFilterSections';
import { ControlViewSection } from './ControlViewSection';
import { AppliedFilterChips } from './AppliedFilterChips';
import { useAppliedFilterChips } from '../../../hooks/useAppliedFilterChips';
import { useFilterState } from '../../../hooks/useFilterState';
import { useSortState } from '../../../hooks/useSortState';
import { useScrollCompensation } from '../../../hooks/useScrollCompensation';

/** タブに出す件数。効いていないときは何も出さない（ゼロを並べても道標にならない） */
function TabCount({ count }: { count: number }) {
  if (count === 0) return null;
  return (
    <span className='rounded-full bg-primary px-1.5 text-[11px] leading-4 font-medium text-primary-foreground'>
      {count}
    </span>
  );
}

const CONTENT_CLASS = 'min-h-0 flex-1 overflow-y-auto px-4 pb-2';

/** 適用中チップ列。フィルタータブの中だけに出す（並び替え / 表示には関係しない） */
function AppliedChips() {
  const { chips, count, removeChip } = useAppliedFilterChips();
  return <AppliedFilterChips chips={chips} count={count} onRemove={removeChip} />;
}

/**
 * フィルタータブの中身。適用中列は固定（shrink-0）、スクロールするのは下の本体だけ。
 * 適用中列が出る・行が増える・消えるときに本体の項目が画面上でずれないよう、高さの変化を打ち消す。
 * タブを切り替えると中身ごと外れるので、フックはこの部品の中で呼ぶ（ref の要素とともに付け直す）
 */
function FilterTabBody() {
  const chipsRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  useScrollCompensation(chipsRef, bodyRef);
  return (
    <>
      <div ref={chipsRef} className='shrink-0'>
        <AppliedChips />
      </div>
      <div ref={bodyRef} className='min-h-0 flex-1 overflow-y-auto px-4 pt-4 pb-2'>
        <ControlFilterSections />
      </div>
    </>
  );
}

/**
 * 統合ドロワーの中身。フィルター / 並び替え / 表示 の3タブで領域を切り替える。
 *
 * タブバーはスクロールさせない（`TabsList` は `shrink-0`、スクロールするのは `TabsContent` の中だけ）。
 * 本体ごとスクロールさせるとタブが流れて消え、切り替えるのに一度上まで戻る必要が出るため。
 * 各タブの中身は畳まず素直に縦に並べる（アコーディオンは 2026-08-01 に廃止）。
 */
export function ControlSections() {
  const { activeFilterCount } = useFilterState();
  const { sortCount } = useSortState();

  return (
    <Tabs defaultValue='filter' className='flex min-h-0 flex-1 flex-col'>
      <TabsList className='mx-4 w-auto shrink-0'>
        <TabsTrigger value='filter' className='flex-1'>
          フィルター
          <TabCount count={activeFilterCount} />
        </TabsTrigger>
        <TabsTrigger value='sort' className='flex-1'>
          並び替え
          <TabCount count={sortCount} />
        </TabsTrigger>
        <TabsTrigger value='view' className='flex-1'>
          表示
        </TabsTrigger>
      </TabsList>

      <TabsContent value='filter' className='flex min-h-0 flex-1 flex-col'>
        <FilterTabBody />
      </TabsContent>
      <TabsContent value='sort' className={CONTENT_CLASS}>
        <ControlSortSection />
      </TabsContent>
      <TabsContent value='view' className={CONTENT_CLASS}>
        <ControlViewSection />
      </TabsContent>
    </Tabs>
  );
}

export default ControlSections;
