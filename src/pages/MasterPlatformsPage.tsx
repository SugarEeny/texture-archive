import { useMemo, useState } from 'react';
import { BadgeCheck, Merge } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { ItemTitle, ItemDescription } from '@/components/ui/item';
import { PlatformProvisionalBadge } from '@/components/PlatformProvisionalBadge';
import { MasterTableLayout } from '@/components/master/MasterTableLayout';
import { MasterItemList } from '@/components/master/MasterItemList';
import { MasterItem } from '@/components/master/MasterItem';
import { MasterRowIcon } from '@/components/master/MasterRowIcon';
import { MasterSortSelect } from '@/components/master/MasterSortSelect';
import { AliasSummaryLine } from '@/components/master/AliasSummaryLine';
import { PlatformMergeDialog } from '@/components/master/PlatformMergeDialog';
import { PlatformFormDialog } from '@/components/master/PlatformFormDialog';
import type { PlatformFormSubmit } from '@/components/master/PlatformFormDialog';
import { DeleteConfirmDialog } from '@/components/master/DeleteConfirmDialog';
import { MasterFilterButton } from '@/components/master/filter/MasterFilterButton';
import { MasterFilterChips } from '@/components/master/filter/MasterFilterChips';
import {
  MASTER_FILTER_CONTENT,
  masterFilterFrame
} from '@/components/master/filter/masterFilterFrame';
import { usePlatforms } from '@/hooks/usePlatforms';
import { useMasterEditDelete } from '@/hooks/useMasterEditDelete';
import { useTableSort } from '@/hooks/useTableSort';
import { useMasterFilter } from '@/hooks/useMasterFilter';
import { api } from '@/services/api';
import type { PlatformWithUsage } from '@/services/api';
import { entityIconUrl } from '@/utils/entityIconUrl';
import { FLUSH_PX_MASTER } from '@/utils/safeArea';
import { masterDeleteReason } from '@/utils/masterDeleteReason';
import { PLATFORM_TYPE_LABELS } from '@/utils/platformTypeLabels';
import { buildPlatformFilterDefs } from '@/utils/masterFilter/defs/platformFilters';
import { cn } from '@/lib/utils';
import { includesMatch } from '@/utils/kanaMatch';
import { MASTER_SEARCH_PLACEHOLDER, matchesRecordId } from '@/utils/masterListFilter';
import { countSortChoices, textSortChoices } from '@/utils/masterSort';

const SORT_OPTIONS = [
  ...textSortChoices('name', '名前'),
  ...countSortChoices('usageCount', '件数')
];

// 引数を取らない定義なので、レンダーごとの再構築を避けてモジュールレベルに置く
const FILTER_DEFS = buildPlatformFilterDefs();

function PlatformIcon({ platform }: { platform: PlatformWithUsage }) {
  const src = entityIconUrl('platforms', platform.id, platform.iconPath);
  if (src) {
    return <img src={src} alt={platform.name} className='w-full h-full object-contain' />;
  }
  return (
    <div className='w-full h-full flex items-center justify-center text-xs font-medium text-muted-foreground/60 select-none'>
      {platform.name.charAt(0)}
    </div>
  );
}

export function MasterPlatformsPage() {
  const { platforms, isLoading, createPlatform, updatePlatform, deletePlatform, refresh } =
    usePlatforms();
  const [search, setSearch] = useState('');
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [mergeFrom, setMergeFrom] = useState<PlatformWithUsage | null>(null);
  const { editTarget, openEdit, closeEdit, editActions, deleteTarget, deleteConfirm } =
    useMasterEditDelete<PlatformWithUsage>({
      deleteFn: (p) => deletePlatform(p.id),
      deleteReason: (p) => masterDeleteReason(p.usageCount),
      // 仮登録の行だけ「確認済みにする」を出す。成功で一覧が読み直され、編集も閉じる。
      // 統合は別のダイアログ。編集を閉じてから開く（未保存の入力は捨てる）
      menu: (p, { closeEdit: close, run }) => [
        ...(p.provisional
          ? [
              {
                label: '確認済みにする',
                icon: BadgeCheck,
                onSelect: () => {
                  void run(() => updatePlatform(p.id, { provisional: false })).then(
                    (ok) => ok && close()
                  );
                }
              }
            ]
          : []),
        {
          label: '統合…',
          icon: Merge,
          onSelect: () => {
            close();
            setMergeFrom(p);
          }
        }
      ]
    });

  const searched = useMemo(
    () => platforms.filter((p) => includesMatch(p.name, search) || matchesRecordId(p.id, search)),
    [platforms, search]
  );
  const { values, filtered, activeCount, chips, setValue, toggleMulti, clear, clearAll } =
    useMasterFilter(searched, FILTER_DEFS);
  const { sorted, sortKey, sortDir, setSort } = useTableSort(
    filtered as unknown as Record<string, unknown>[]
  );
  const count = { shown: filtered.length, total: platforms.length };

  // アイコンはバイナリなので JSON と分けて送り、送った後に一覧を取り直す
  const handleCreate = async ({
    name,
    type,
    iconFile,
    domains,
    aliases,
    billingPeriod
  }: PlatformFormSubmit) => {
    const created = await createPlatform({
      name,
      type,
      billingPeriod,
      ...(domains && { domains }),
      ...(aliases && { aliases })
    });
    if (iconFile) {
      await api.uploadPlatformIcon(created.id, iconFile);
      await refresh();
    }
    setIsAddOpen(false);
  };

  const handleUpdate = async ({
    name,
    type,
    iconFile,
    removeIcon,
    domains,
    aliases,
    billingPeriod
  }: PlatformFormSubmit) => {
    const id = editTarget!.id;
    await updatePlatform(id, {
      name,
      type,
      billingPeriod,
      // 名前を直す = 確認とみなす（仮登録の行だけ印を外す）
      ...(editTarget!.provisional && { provisional: false as const }),
      ...(removeIcon && { iconPath: null }),
      ...(domains && { domains }),
      ...(aliases && { aliases })
    });
    if (iconFile) {
      await api.uploadPlatformIcon(id, iconFile);
      await refresh();
    }
    closeEdit();
  };

  return (
    <div className={cn('h-full pt-5', FLUSH_PX_MASTER, masterFilterFrame(filterOpen))}>
      <div className={MASTER_FILTER_CONTENT}>
        <div className='flex-1 min-h-0'>
          <MasterTableLayout
            title='プラットフォーム情報'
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
                defs={FILTER_DEFS}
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
              emptyMessage='プラットフォームは登録されていません。「追加」から自由に登録できます'
              hasActiveFilters={activeCount > 0}
            >
              {(sorted as unknown as PlatformWithUsage[]).map((p) => (
                <MasterItem
                  key={p.id}
                  onOpen={() => openEdit(p)}
                  leading={
                    <MasterRowIcon>
                      <PlatformIcon platform={p} />
                    </MasterRowIcon>
                  }
                >
                  <ItemTitle>
                    {p.name}
                    {p.provisional && <PlatformProvisionalBadge />}
                  </ItemTitle>
                  <ItemDescription>
                    <Badge variant='secondary' className='font-normal'>
                      {PLATFORM_TYPE_LABELS[p.type]}
                    </Badge>{' '}
                    {p.usageCount}件
                    {p.domains.length > 0 && (
                      <span className='text-muted-foreground/70'>
                        {'　'}
                        {p.domains.join(' / ')}
                      </span>
                    )}
                  </ItemDescription>
                  <AliasSummaryLine aliases={p.aliases} />
                </MasterItem>
              ))}
            </MasterItemList>
          </MasterTableLayout>
        </div>
      </div>

      <PlatformFormDialog
        open={isAddOpen}
        onOpenChange={setIsAddOpen}
        title='プラットフォームを追加'
        onSubmit={handleCreate}
      />

      <PlatformFormDialog
        key={editTarget?.id ?? 'edit'}
        open={editTarget !== null}
        onOpenChange={(open) => {
          if (!open) closeEdit();
        }}
        title='プラットフォームを編集'
        initialValues={editTarget ?? undefined}
        actions={editActions}
        onSubmit={handleUpdate}
      />

      {/* 「統合…」を選んだ行が決まって初めて開ける操作なので、対象がある時だけマウントする */}
      {mergeFrom && (
        <PlatformMergeDialog
          key={mergeFrom.id}
          from={mergeFrom}
          platforms={platforms}
          onClose={() => setMergeFrom(null)}
          refresh={refresh}
        />
      )}

      <DeleteConfirmDialog {...deleteConfirm} entityName={deleteTarget?.name ?? ''} />
    </div>
  );
}
