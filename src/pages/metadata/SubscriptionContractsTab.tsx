import { useState, useMemo } from 'react';
import { PaymentsImportEntryButton } from '../../components/inbox/creators/PaymentsImportEntryButton';
import { MasterTableLayout } from '@/components/master/MasterTableLayout';
import { MasterItemList } from '@/components/master/MasterItemList';
import { MasterSortSelect } from '@/components/master/MasterSortSelect';
import { DeleteConfirmDialog } from '@/components/master/DeleteConfirmDialog';
import { SubscriptionContractRow } from '@/components/master/SubscriptionContractRow';
import { SubscriptionContractFormDialog } from '@/components/master/SubscriptionContractFormDialog';
import { MasterFilterButton } from '@/components/master/filter/MasterFilterButton';
import { MasterFilterChips } from '@/components/master/filter/MasterFilterChips';
import {
  MASTER_FILTER_CONTENT,
  masterFilterFrame
} from '@/components/master/filter/masterFilterFrame';
import { useSubscriptionContracts } from '@/hooks/useSubscriptionContracts';
import { useMasterEditDelete } from '@/hooks/useMasterEditDelete';
import { useSubscriptionPlans } from '@/hooks/useSubscriptionPlans';
import { usePlatforms } from '@/hooks/usePlatforms';
import { useTableSort } from '@/hooks/useTableSort';
import { useMasterFilter } from '@/hooks/useMasterFilter';
import { useMasterData } from '@/contexts/useMasterData';
import type { SubscriptionContract } from '@/services/api';
import { FLUSH_PX_MASTER } from '@/utils/safeArea';
import { creatorDisplayLabel } from '@/utils/creatorDisplayLabel';
import { buildContractFilterDefs } from '@/utils/masterFilter/defs/contractFilters';
import { cn } from '@/lib/utils';
import { includesMatch } from '@/utils/kanaMatch';
import { MASTER_SEARCH_PLACEHOLDER, matchesRecordId } from '@/utils/masterListFilter';
import { textSortChoices, type SortChoice } from '@/utils/masterSort';

const SORT_OPTIONS: SortChoice[] = [
  ...textSortChoices('targetName', '対象'),
  { key: 'amount', dir: 'desc', label: '金額が高い順' },
  { key: 'amount', dir: 'asc', label: '金額が低い順' },
  { key: 'startedAt', dir: 'desc', label: '開始日が新しい順' },
  { key: 'startedAt', dir: 'asc', label: '開始日が古い順' }
];

/** 決済から取り込んだ契約を消すと、結ばれていた決済は未取り込みへ戻る（サーバーは SetNull）ことを伝える */
function deleteNotice(contract: SubscriptionContract | null | undefined): string | undefined {
  if (!contract || contract.source !== 'inbox' || contract.paymentCount <= 0) return undefined;
  return `決済から取り込んだ契約です。元の決済 ${contract.paymentCount} 件は「未取り込み」に戻り、決済の取り込みにもう一度出ます。`;
}

export function SubscriptionContractsTab() {
  const { contracts, isLoading, error, createContract, updateContract, deleteContract } =
    useSubscriptionContracts();
  // 廃止プランの過去契約も編集できるように、プランは廃止済みを含めて取る
  const { plans, isLoading: plansLoading } = useSubscriptionPlans();
  const { platforms, isLoading: platformsLoading } = usePlatforms();
  const { creatorsWithId } = useMasterData();
  // 選択肢・一覧は文字列しか出せないので、同名別人を見分けられるよう区別用テキストを添えた名前にする
  const creators = useMemo(
    () => (creatorsWithId ?? []).map((c) => ({ id: c.id, name: creatorDisplayLabel(c) })),
    [creatorsWithId]
  );

  const [search, setSearch] = useState('');
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  // 契約は他から参照されないので、削除できない理由（deleteReason）は無い
  const { editTarget, openEdit, closeEdit, editActions, deleteTarget, deleteConfirm } =
    useMasterEditDelete<SubscriptionContract>({ deleteFn: (c) => deleteContract(c.id) });

  const searched = useMemo(() => {
    return contracts.filter(
      (c) =>
        includesMatch(c.targetName, search) ||
        includesMatch(c.note ?? '', search) ||
        matchesRecordId(c.id, search)
    );
  }, [contracts, search]);

  // ラベル解決元（プラン一覧・プラットフォーム一覧）が両方揃うまでは resolveLabel が
  // 引けなくても「削除済み」と判定しない（取得前に選択中の全件が一瞬削除済みに見えるのを防ぐ）
  const labelsReady = !plansLoading && !platformsLoading;
  const filterDefs = useMemo(
    () => buildContractFilterDefs(contracts, plans, platforms, labelsReady),
    [contracts, plans, platforms, labelsReady]
  );
  const { values, filtered, activeCount, chips, setValue, toggleMulti, clear, clearAll } =
    useMasterFilter(searched, filterDefs);

  // 既定（sortKey=null）はサーバーの並び順 = 開始日の新しい順
  const { sorted, sortKey, sortDir, setSort } = useTableSort(
    filtered as unknown as Record<string, unknown>[]
  );
  const count = { shown: filtered.length, total: contracts.length };

  return (
    <div className={cn('h-full pt-5', FLUSH_PX_MASTER, masterFilterFrame(filterOpen))}>
      <div className={MASTER_FILTER_CONTENT}>
        <div className='flex-1 min-h-0'>
          <MasterTableLayout
            title='サブスク契約'
            count={count}
            searchValue={search}
            onSearchChange={setSearch}
            searchPlaceholder={MASTER_SEARCH_PLACEHOLDER}
            onAdd={() => setIsAddOpen(true)}
            actions={<PaymentsImportEntryButton label='決済から取り込む' countStyle='paren' />}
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
            {/* 非 admin は GET も 403。空一覧と区別が付かないと「消えた」と読まれる */}
            {error && (
              <p role='alert' className='mb-3 text-sm text-destructive'>
                {error}
              </p>
            )}
            <MasterFilterChips chips={chips} onClear={clear} onClearAll={clearAll} />
            <MasterItemList
              isLoading={isLoading}
              isEmpty={filtered.length === 0}
              search={search}
              hasActiveFilters={activeCount > 0}
            >
              {(sorted as unknown as SubscriptionContract[]).map((c) => (
                <SubscriptionContractRow key={c.id} contract={c} onOpen={openEdit} />
              ))}
            </MasterItemList>
          </MasterTableLayout>
        </div>
      </div>

      <SubscriptionContractFormDialog
        open={isAddOpen}
        onOpenChange={setIsAddOpen}
        title='契約を追加'
        plans={plans}
        platforms={platforms}
        creators={creators}
        onSubmit={async (data) => {
          await createContract(data);
          setIsAddOpen(false);
        }}
      />

      <SubscriptionContractFormDialog
        key={editTarget?.id ?? 'edit'}
        open={editTarget !== null}
        onOpenChange={(open) => {
          if (!open) closeEdit();
        }}
        title='契約を編集'
        plans={plans}
        platforms={platforms}
        creators={creators}
        initialValues={editTarget ?? undefined}
        actions={editActions}
        onSubmit={async (data) => {
          await updateContract(editTarget!.id, data);
          closeEdit();
        }}
      />

      <DeleteConfirmDialog
        {...deleteConfirm}
        entityName={deleteTarget?.targetName ?? ''}
        description='この契約を消すと過去の支出集計も変わります。'
        notice={deleteNotice(deleteTarget)}
      />
    </div>
  );
}
