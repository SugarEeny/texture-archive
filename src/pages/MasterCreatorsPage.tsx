import { useMemo, useState } from 'react';
import { Merge } from 'lucide-react';
import { ItemTitle, ItemDescription } from '@/components/ui/item';
import { MasterTableLayout } from '@/components/master/MasterTableLayout';
import { MasterItemList } from '@/components/master/MasterItemList';
import { MasterItem } from '@/components/master/MasterItem';
import { MasterRowIcon } from '@/components/master/MasterRowIcon';
import { MasterSortSelect } from '@/components/master/MasterSortSelect';
import { AliasSummaryLine } from '@/components/master/AliasSummaryLine';
import { EntityMergeDialog } from '@/components/master/EntityMergeDialog/EntityMergeDialog';
import { CreatorFormDialog } from '@/components/master/CreatorFormDialog';
import { DeleteConfirmDialog } from '@/components/master/DeleteConfirmDialog';
import { MasterFilterButton } from '@/components/master/filter/MasterFilterButton';
import { MasterFilterChips } from '@/components/master/filter/MasterFilterChips';
import {
  MASTER_FILTER_CONTENT,
  masterFilterFrame
} from '@/components/master/filter/masterFilterFrame';
import { AdultTag } from '@/components/common/AdultTag';
import { PeopleAvatar } from '@/components/people/PeopleAvatar';
import { useCreators } from '@/hooks/useCreators';
import { useMasterEditDelete } from '@/hooks/useMasterEditDelete';
import { usePlatforms } from '@/hooks/usePlatforms';
import { useTableSort } from '@/hooks/useTableSort';
import { useMasterFilter } from '@/hooks/useMasterFilter';
import { useMasterData } from '@/contexts/useMasterData';
import { api } from '@/services/api';
import type { CreatorWithUsage } from '@/services/api';
import { toCreatorMergeCandidate } from '@/utils/entityMerge';
import { FLUSH_PX_MASTER } from '@/utils/safeArea';
import { masterDeleteReason } from '@/utils/masterDeleteReason';
import {
  MASTER_SEARCH_PLACEHOLDER,
  matchesMasterSearch,
  matchesRecordId
} from '@/utils/masterListFilter';
import { buildCreatorFilterDefs } from '@/utils/masterFilter/defs/creatorFilters';
import { cn } from '@/lib/utils';
import { countSortChoices, textSortChoices } from '@/utils/masterSort';

const SORT_OPTIONS = [
  ...textSortChoices('name', '名前'),
  ...countSortChoices('usageCount', '件数')
];

export function MasterCreatorsPage() {
  const { creators, isLoading, createCreator, updateCreator, deleteCreator, refresh } =
    useCreators();
  // リンクの手動指定に使う候補（自動判定はサーバーがドメインから解決する）
  const { platforms } = usePlatforms();
  const { creatorTypes, isLoaded: isMasterDataLoaded } = useMasterData();
  const [search, setSearch] = useState('');
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [mergeFrom, setMergeFrom] = useState<CreatorWithUsage | null>(null);
  const { editTarget, openEdit, closeEdit, editActions, deleteTarget, deleteConfirm } =
    useMasterEditDelete<CreatorWithUsage>({
      deleteFn: (c) => deleteCreator(c.id),
      deleteReason: (c) => masterDeleteReason(c.usageCount),
      // 統合は別のダイアログ。編集を閉じてから開く（未保存の入力は捨てる）
      menu: (c, { closeEdit: closeEditDialog }) => [
        {
          label: '統合…',
          icon: Merge,
          onSelect: () => {
            closeEditDialog();
            setMergeFrom(c);
          }
        }
      ]
    });

  const searched = useMemo(
    () => creators.filter((c) => matchesMasterSearch(c, search) || matchesRecordId(c.id, search)),
    [creators, search]
  );
  const filterDefs = useMemo(
    () => buildCreatorFilterDefs(creatorTypes, isMasterDataLoaded),
    [creatorTypes, isMasterDataLoaded]
  );
  const { values, filtered, activeCount, chips, setValue, toggleMulti, clear, clearAll } =
    useMasterFilter(searched, filterDefs);
  const { sorted, sortKey, sortDir, setSort } = useTableSort(
    filtered as unknown as Record<string, unknown>[]
  );
  const count = { shown: filtered.length, total: creators.length };

  return (
    <div className={cn('h-full pt-5', FLUSH_PX_MASTER, masterFilterFrame(filterOpen))}>
      <div className={MASTER_FILTER_CONTENT}>
        <div className='flex-1 min-h-0'>
          <MasterTableLayout
            title='クリエイター情報'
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
              {(sorted as unknown as CreatorWithUsage[]).map((c) => (
                <MasterItem
                  key={c.id}
                  onOpen={() => openEdit(c)}
                  leading={
                    <MasterRowIcon>
                      <PeopleAvatar
                        kind='creator'
                        id={c.id}
                        name={c.name}
                        iconPath={c.iconPath}
                        className='w-full h-full rounded-none text-xs'
                      />
                    </MasterRowIcon>
                  }
                >
                  <ItemTitle className='max-w-full'>
                    <span className='min-w-0 truncate'>{c.name}</span>
                    {c.adult === true && <AdultTag />}
                  </ItemTitle>
                  <ItemDescription>
                    {c.distinguishingText ?? '-'}
                    {'　'}
                    {c.usageCount}件
                  </ItemDescription>
                  <AliasSummaryLine aliases={c.aliases} />
                </MasterItem>
              ))}
            </MasterItemList>
          </MasterTableLayout>
        </div>
      </div>

      <CreatorFormDialog
        open={isAddOpen}
        onOpenChange={setIsAddOpen}
        title='クリエイターを追加'
        platforms={platforms}
        onSubmit={async ({ name, distinguishingText, iconFile, links, aliases, adult, cover }) => {
          const created = await createCreator(
            {
              name,
              distinguishingText,
              ...(links && { links }),
              ...(aliases && { aliases }),
              ...(adult !== undefined && { adult })
            },
            cover
          );
          if (iconFile) {
            await api.uploadCreatorIcon(created.id, iconFile);
            await refresh();
          }
          setIsAddOpen(false);
        }}
      />

      <CreatorFormDialog
        key={editTarget?.id ?? 'edit'}
        open={editTarget !== null}
        onOpenChange={(open) => {
          if (!open) closeEdit();
        }}
        title='クリエイターを編集'
        platforms={platforms}
        initialValues={
          editTarget
            ? {
                id: editTarget.id,
                name: editTarget.name,
                distinguishingText: editTarget.distinguishingText,
                iconPath: editTarget.iconPath,
                coverPath: editTarget.coverPath,
                links: editTarget.links,
                aliases: editTarget.aliases,
                adult: editTarget.adult
              }
            : undefined
        }
        actions={editActions}
        onSubmit={async ({
          name,
          distinguishingText,
          iconFile,
          removeIcon,
          links,
          aliases,
          adult,
          cover
        }) => {
          await updateCreator(
            editTarget!.id,
            {
              name,
              distinguishingText,
              ...(removeIcon && { iconPath: null }),
              ...(links && { links }),
              ...(aliases && { aliases }),
              ...(adult !== undefined && { adult })
            },
            cover
          );
          if (iconFile) {
            await api.uploadCreatorIcon(editTarget!.id, iconFile);
            await refresh();
          }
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
          kind='creator'
          from={toCreatorMergeCandidate(mergeFrom)}
          candidates={creators.map(toCreatorMergeCandidate)}
          onPreview={(body) => api.previewEntityMerge('creator', body)}
          onApply={async (body) => {
            const result = await api.applyEntityMerge('creator', body);
            await refresh();
            return result;
          }}
        />
      )}

      <DeleteConfirmDialog {...deleteConfirm} entityName={deleteTarget?.name ?? ''} />
    </div>
  );
}
