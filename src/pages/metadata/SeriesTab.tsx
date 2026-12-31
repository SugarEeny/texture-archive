import { useMemo, useState } from 'react';
import { Merge } from 'lucide-react';
import { ItemTitle, ItemDescription } from '@/components/ui/item';
import { MasterTableLayout } from '@/components/master/MasterTableLayout';
import { MasterItemList } from '@/components/master/MasterItemList';
import { MasterItem } from '@/components/master/MasterItem';
import { MasterSortSelect } from '@/components/master/MasterSortSelect';
import { AliasSummaryLine } from '@/components/master/AliasSummaryLine';
import { EntityMergeDialog } from '@/components/master/EntityMergeDialog/EntityMergeDialog';
import { DeleteConfirmDialog } from '@/components/master/DeleteConfirmDialog';
import { SeriesFormDialog } from '@/components/master/SeriesFormDialog';
import { MasterFilterButton } from '@/components/master/filter/MasterFilterButton';
import { MasterFilterChips } from '@/components/master/filter/MasterFilterChips';
import {
  MASTER_FILTER_CONTENT,
  masterFilterFrame
} from '@/components/master/filter/masterFilterFrame';
import { useSeries } from '@/hooks/useSeries';
import { useMasterEditDelete } from '@/hooks/useMasterEditDelete';
import { useTableSort } from '@/hooks/useTableSort';
import { useMasterFilter } from '@/hooks/useMasterFilter';
import { api } from '@/services/api';
import type { SeriesWithUsage } from '@/services/api';
import { toSeriesMergeCandidate } from '@/utils/entityMerge';
import { FLUSH_PX_MASTER } from '@/utils/safeArea';
import { masterDeleteReason } from '@/utils/masterDeleteReason';
import {
  MASTER_SEARCH_PLACEHOLDER,
  matchesMasterSearch,
  matchesRecordId
} from '@/utils/masterListFilter';
import { buildSeriesFilterDefs } from '@/utils/masterFilter/defs/seriesFilters';
import { cn } from '@/lib/utils';
import { countSortChoices, textSortChoices } from '@/utils/masterSort';

const SORT_OPTIONS = [
  ...textSortChoices('title', 'タイトル'),
  ...countSortChoices('usageCount', '件数')
];

// 引数を取らないため画面ロードのたびに作り直す必要がない（モジュールレベルの定数で足りる）
const SERIES_FILTER_DEFS = buildSeriesFilterDefs();

export function SeriesTab() {
  const { series, isLoading, createSeries, updateSeries, deleteSeries, refresh } = useSeries();
  const [search, setSearch] = useState('');
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [mergeFrom, setMergeFrom] = useState<SeriesWithUsage | null>(null);
  const { editTarget, openEdit, closeEdit, editActions, deleteTarget, deleteConfirm } =
    useMasterEditDelete<SeriesWithUsage>({
      deleteFn: (s) => deleteSeries(s.id),
      deleteReason: (s) => masterDeleteReason(s.usageCount),
      // 統合は別のダイアログ。編集を閉じてから開く（未保存の入力は捨てる）
      menu: (s, { closeEdit: closeEditDialog }) => [
        {
          label: '統合…',
          icon: Merge,
          onSelect: () => {
            closeEditDialog();
            setMergeFrom(s);
          }
        }
      ]
    });

  const searched = useMemo(
    () =>
      series.filter(
        (s) =>
          matchesMasterSearch({ name: s.title, aliases: s.aliases }, search) ||
          matchesRecordId(s.id, search)
      ),
    [series, search]
  );
  const { values, filtered, activeCount, chips, setValue, toggleMulti, clear, clearAll } =
    useMasterFilter(searched, SERIES_FILTER_DEFS);
  const { sorted, sortKey, sortDir, setSort } = useTableSort(
    filtered as unknown as Record<string, unknown>[]
  );
  const count = { shown: filtered.length, total: series.length };

  return (
    <div className={cn('h-full pt-5', FLUSH_PX_MASTER, masterFilterFrame(filterOpen))}>
      <div className={MASTER_FILTER_CONTENT}>
        <div className='flex-1 min-h-0'>
          <MasterTableLayout
            title='シリーズ情報'
            count={count}
            searchValue={search}
            onSearchChange={setSearch}
            searchPlaceholder={MASTER_SEARCH_PLACEHOLDER}
            onAdd={() => setIsAddOpen(true)}
            sortControl={
              <MasterSortSelect
                options={SORT_OPTIONS}
                sortKey={sortKey as string | null}
                sortDir={sortDir}
                onChange={setSort}
              />
            }
            filterControl={
              <MasterFilterButton
                defs={SERIES_FILTER_DEFS}
                count={count}
                values={values}
                setValue={setValue}
                toggleMulti={toggleMulti}
                clearAll={clearAll}
                activeCount={activeCount}
                open={filterOpen}
                onOpenChange={setFilterOpen}
              />
            }
          >
            <MasterFilterChips chips={chips} onClear={clear} onClearAll={clearAll} />
            <MasterItemList
              isLoading={isLoading}
              isEmpty={filtered.length === 0}
              search={search}
              hasActiveFilters={activeCount > 0}
            >
              {(sorted as unknown as SeriesWithUsage[]).map((s) => (
                <MasterItem key={s.id} onOpen={() => openEdit(s)}>
                  <ItemTitle>{s.title}</ItemTitle>
                  <ItemDescription>{s.usageCount}件</ItemDescription>
                  <AliasSummaryLine aliases={s.aliases} />
                </MasterItem>
              ))}
            </MasterItemList>
          </MasterTableLayout>
        </div>
      </div>

      <SeriesFormDialog
        open={isAddOpen}
        onOpenChange={setIsAddOpen}
        title='シリーズを追加'
        onSubmit={async (data) => {
          await createSeries(data);
          setIsAddOpen(false);
        }}
      />

      <SeriesFormDialog
        key={editTarget?.id ?? 'edit'}
        open={editTarget !== null}
        onOpenChange={(open) => {
          if (!open) closeEdit();
        }}
        title='シリーズを編集'
        initialValues={editTarget ?? undefined}
        actions={editActions}
        onSubmit={async (data) => {
          await updateSeries(editTarget!.id, data);
          closeEdit();
        }}
      />

      {/* 「統合…」を選んだ行が決まって初めて開ける操作なので、対象がある時だけマウントする */}
      {mergeFrom && (
        <EntityMergeDialog
          key={mergeFrom.id}
          open
          onOpenChange={(open) => {
            if (!open) setMergeFrom(null);
          }}
          kind='series'
          from={toSeriesMergeCandidate(mergeFrom)}
          candidates={series.map(toSeriesMergeCandidate)}
          onPreview={(body) => api.previewEntityMerge('series', body)}
          onApply={async (body) => {
            const result = await api.applyEntityMerge('series', body);
            await refresh();
            return result;
          }}
        />
      )}

      <DeleteConfirmDialog {...deleteConfirm} entityName={deleteTarget?.title ?? ''} />
    </div>
  );
}
