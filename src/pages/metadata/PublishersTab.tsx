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
import { DeleteConfirmDialog } from '@/components/master/DeleteConfirmDialog';
import { PublisherFormDialog } from '@/components/master/PublisherFormDialog';
import { MasterFilterButton } from '@/components/master/filter/MasterFilterButton';
import { MasterFilterChips } from '@/components/master/filter/MasterFilterChips';
import {
  MASTER_FILTER_CONTENT,
  masterFilterFrame
} from '@/components/master/filter/masterFilterFrame';
import { usePublishers } from '@/hooks/usePublishers';
import { useMasterEditDelete } from '@/hooks/useMasterEditDelete';
import { usePlatforms } from '@/hooks/usePlatforms';
import { useTableSort } from '@/hooks/useTableSort';
import { useMasterFilter } from '@/hooks/useMasterFilter';
import { api } from '@/services/api';
import type { PublisherWithUsage } from '@/services/api';
import { entityIconUrl } from '@/utils/entityIconUrl';
import { toPublisherMergeCandidate } from '@/utils/entityMerge';
import { FLUSH_PX_MASTER } from '@/utils/safeArea';
import { masterDeleteReason } from '@/utils/masterDeleteReason';
import {
  MASTER_SEARCH_PLACEHOLDER,
  matchesMasterSearch,
  matchesRecordId
} from '@/utils/masterListFilter';
import { buildPublisherFilterDefs } from '@/utils/masterFilter/defs/publisherFilters';
import { cn } from '@/lib/utils';
import { countSortChoices, textSortChoices } from '@/utils/masterSort';

const SORT_OPTIONS = [
  ...textSortChoices('name', '名前'),
  ...countSortChoices('usageCount', '件数')
];

// 引数を取らないため画面ロードのたびに作り直す必要がない（モジュールレベルの定数で足りる）
const PUBLISHER_FILTER_DEFS = buildPublisherFilterDefs();

function PublisherIcon({ publisher }: { publisher: PublisherWithUsage }) {
  const src = entityIconUrl('publishers', publisher.id, publisher.iconPath);
  if (src) {
    return <img src={src} alt={publisher.name} className='w-full h-full object-contain' />;
  }
  return (
    <div className='w-full h-full flex items-center justify-center text-xs font-medium text-muted-foreground/60 select-none'>
      {publisher.name.charAt(0)}
    </div>
  );
}

export function PublishersTab() {
  const { publishers, isLoading, createPublisher, updatePublisher, deletePublisher, refresh } =
    usePublishers();
  // リンクの手動指定に使う候補（自動判定はサーバーがドメインから解決する）
  const { platforms } = usePlatforms();
  const [search, setSearch] = useState('');
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [mergeFrom, setMergeFrom] = useState<PublisherWithUsage | null>(null);
  const { editTarget, openEdit, closeEdit, editActions, deleteTarget, deleteConfirm } =
    useMasterEditDelete<PublisherWithUsage>({
      deleteFn: (p) => deletePublisher(p.id),
      deleteReason: (p) => masterDeleteReason(p.usageCount),
      // 統合は別のダイアログ。編集を閉じてから開く（未保存の入力は捨てる）
      menu: (p, { closeEdit: closeEditDialog }) => [
        {
          label: '統合…',
          icon: Merge,
          onSelect: () => {
            closeEditDialog();
            setMergeFrom(p);
          }
        }
      ]
    });

  const searched = useMemo(
    () => publishers.filter((p) => matchesMasterSearch(p, search) || matchesRecordId(p.id, search)),
    [publishers, search]
  );
  const { values, filtered, activeCount, chips, setValue, toggleMulti, clear, clearAll } =
    useMasterFilter(searched, PUBLISHER_FILTER_DEFS);
  const { sorted, sortKey, sortDir, setSort } = useTableSort(
    filtered as unknown as Record<string, unknown>[]
  );
  const count = { shown: filtered.length, total: publishers.length };

  return (
    <div className={cn('h-full pt-5', FLUSH_PX_MASTER, masterFilterFrame(filterOpen))}>
      <div className={MASTER_FILTER_CONTENT}>
        <div className='flex-1 min-h-0'>
          <MasterTableLayout
            title='パブリッシャー情報'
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
                defs={PUBLISHER_FILTER_DEFS}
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
              {(sorted as unknown as PublisherWithUsage[]).map((p) => (
                <MasterItem
                  key={p.id}
                  onOpen={() => openEdit(p)}
                  leading={
                    <MasterRowIcon>
                      <PublisherIcon publisher={p} />
                    </MasterRowIcon>
                  }
                >
                  <ItemTitle>{p.name}</ItemTitle>
                  <ItemDescription>{p.usageCount}件</ItemDescription>
                  <AliasSummaryLine aliases={p.aliases} />
                </MasterItem>
              ))}
            </MasterItemList>
          </MasterTableLayout>
        </div>
      </div>

      <PublisherFormDialog
        open={isAddOpen}
        onOpenChange={setIsAddOpen}
        title='パブリッシャーを追加'
        platforms={platforms}
        onSubmit={async ({ name, nameReading, iconFile, links, aliases }) => {
          const created = await createPublisher({
            name,
            nameReading,
            ...(links && { links }),
            ...(aliases && { aliases })
          });
          if (iconFile) {
            await api.uploadPublisherIcon(created.id, iconFile);
            await refresh();
          }
          setIsAddOpen(false);
        }}
      />

      <PublisherFormDialog
        key={editTarget?.id ?? 'edit'}
        open={editTarget !== null}
        onOpenChange={(open) => {
          if (!open) closeEdit();
        }}
        title='パブリッシャーを編集'
        platforms={platforms}
        initialValues={
          editTarget
            ? {
                id: editTarget.id,
                name: editTarget.name,
                nameReading: editTarget.nameReading,
                iconPath: editTarget.iconPath,
                links: editTarget.links,
                aliases: editTarget.aliases
              }
            : undefined
        }
        actions={editActions}
        onSubmit={async ({ name, nameReading, iconFile, removeIcon, links, aliases }) => {
          await updatePublisher(editTarget!.id, {
            name,
            nameReading,
            ...(removeIcon && { iconPath: null }),
            ...(links && { links }),
            ...(aliases && { aliases })
          });
          if (iconFile) {
            await api.uploadPublisherIcon(editTarget!.id, iconFile);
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
          kind='publisher'
          from={toPublisherMergeCandidate(mergeFrom)}
          candidates={publishers.map(toPublisherMergeCandidate)}
          onPreview={(body) => api.previewEntityMerge('publisher', body)}
          onApply={async (body) => {
            const result = await api.applyEntityMerge('publisher', body);
            await refresh();
            return result;
          }}
        />
      )}

      <DeleteConfirmDialog {...deleteConfirm} entityName={deleteTarget?.name ?? ''} />
    </div>
  );
}
