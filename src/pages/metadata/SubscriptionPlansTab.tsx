import { useState, useMemo } from 'react';
import { Archive, ArchiveRestore } from 'lucide-react';
import { MasterTableLayout } from '@/components/master/MasterTableLayout';
import { MasterItemList } from '@/components/master/MasterItemList';
import { SubscriptionPlanRow } from '@/components/master/SubscriptionPlanRow';
import { MasterSortSelect } from '@/components/master/MasterSortSelect';
import { DeleteConfirmDialog } from '@/components/master/DeleteConfirmDialog';
import { SubscriptionPlanFormDialog } from '@/components/master/SubscriptionPlanFormDialog';
import { MasterFilterButton } from '@/components/master/filter/MasterFilterButton';
import { MasterFilterChips } from '@/components/master/filter/MasterFilterChips';
import { MASTER_FILTER_OPEN_INSET } from '@/components/master/filter/MasterFilterDrawer';
import { useSubscriptionPlans } from '@/hooks/useSubscriptionPlans';
import { useMasterEditDelete } from '@/hooks/useMasterEditDelete';
import { usePlatforms } from '@/hooks/usePlatforms';
import { useTableSort } from '@/hooks/useTableSort';
import { useMasterFilter } from '@/hooks/useMasterFilter';
import { useMasterData } from '@/contexts/useMasterData';
import type { SubscriptionPlanWithUsage } from '@/services/api';
import { FLUSH_PX_MASTER } from '@/utils/safeArea';
import { masterDeleteReason } from '@/utils/masterDeleteReason';
import { creatorDisplayLabel } from '@/utils/creatorDisplayLabel';
import { buildPlanFilterDefs } from '@/utils/masterFilter/defs/planFilters';
import { cn } from '@/lib/utils';
import { includesMatch } from '@/utils/kanaMatch';

const SORT_OPTIONS = [
  { key: 'name', label: '名前順' },
  { key: 'tier', label: 'Tier 順' },
  { key: 'usageCount', label: '使用件数順' }
];

export function SubscriptionPlansTab() {
  const { plans, isLoading, createPlan, updatePlan, deletePlan, archivePlan } =
    useSubscriptionPlans();
  const { platforms, isLoading: isPlatformsLoading } = usePlatforms();
  const [search, setSearch] = useState('');
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const { editTarget, openEdit, closeEdit, editActions, deleteTarget, deleteConfirm } =
    useMasterEditDelete<SubscriptionPlanWithUsage>({
      deleteFn: (p) => deletePlan(p.id),
      deleteReason: (p) => masterDeleteReason(p.usageCount),
      // 廃止・復活はその場で実行する操作。成功したら編集を閉じ、失敗は編集ダイアログの中に出す
      menu: (p, { run, closeEdit: closeEditDialog }) => {
        const archived = p.archivedAt !== null;
        return [
          {
            label: archived ? '復活させる' : '廃止にする',
            icon: archived ? ArchiveRestore : Archive,
            onSelect: async () => {
              const fallback = archived ? '復活に失敗しました' : '廃止に失敗しました';
              if (await run(() => archivePlan(p.id), { fallback })) closeEditDialog();
            }
          }
        ];
      }
    });
  const { creatorsWithId, isLoaded: isMasterDataLoaded } = useMasterData();
  // 選択肢・一覧は文字列しか出せないので、同名別人を見分けられるよう区別用テキストを添えた名前にする
  const creators = useMemo(
    () => (creatorsWithId ?? []).map((c) => ({ id: c.id, name: creatorDisplayLabel(c) })),
    [creatorsWithId]
  );

  const searched = useMemo(
    () => plans.filter((p) => includesMatch(p.name, search)),
    [plans, search]
  );
  const filterDefs = useMemo(
    () =>
      buildPlanFilterDefs(plans, creatorsWithId, platforms, {
        author: isMasterDataLoaded,
        platform: !isPlatformsLoading
      }),
    [plans, creatorsWithId, platforms, isMasterDataLoaded, isPlatformsLoading]
  );
  const { values, filtered, activeCount, chips, setValue, toggleMulti, clear, clearAll } =
    useMasterFilter(searched, filterDefs);
  const { sorted, sortKey, sortDir, toggleSort } = useTableSort(
    filtered as unknown as Record<string, unknown>[]
  );
  const count = { shown: filtered.length, total: plans.length };

  return (
    <div
      className={cn(
        'h-full pt-5 transition-[padding]',
        FLUSH_PX_MASTER,
        filterOpen && MASTER_FILTER_OPEN_INSET
      )}
    >
      <div className='mx-auto flex h-full max-w-5xl flex-col'>
        <div className='flex-1 min-h-0'>
          <MasterTableLayout
            title='サブスクプラン情報'
            count={count}
            searchValue={search}
            onSearchChange={setSearch}
            onAdd={() => setIsAddOpen(true)}
            sortControl={
              <MasterSortSelect
                options={SORT_OPTIONS}
                sortKey={sortKey as string | null}
                sortDir={sortDir}
                onToggle={toggleSort}
              />
            }
            filterControl={
              <MasterFilterButton
                defs={filterDefs}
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
              {(sorted as unknown as SubscriptionPlanWithUsage[]).map((p) => (
                <SubscriptionPlanRow
                  key={p.id}
                  plan={p}
                  authorName={creators.find((c) => c.id === p.authorId)?.name ?? '-'}
                  onOpen={openEdit}
                />
              ))}
            </MasterItemList>
          </MasterTableLayout>
        </div>
      </div>

      <SubscriptionPlanFormDialog
        open={isAddOpen}
        onOpenChange={setIsAddOpen}
        title='プランを追加'
        creators={creators}
        onSubmit={async ({ banner, ...data }) => {
          await createPlan(data, banner);
          setIsAddOpen(false);
        }}
      />

      <SubscriptionPlanFormDialog
        key={editTarget?.id ?? 'edit'}
        open={editTarget !== null}
        onOpenChange={(open) => {
          if (!open) closeEdit();
        }}
        title='プランを編集'
        creators={creators}
        initialValues={editTarget ?? undefined}
        actions={editActions}
        onSubmit={async ({ banner, ...data }) => {
          await updatePlan(editTarget!.id, data, banner);
          closeEdit();
        }}
      />

      <DeleteConfirmDialog {...deleteConfirm} entityName={deleteTarget?.name ?? ''} />
    </div>
  );
}
