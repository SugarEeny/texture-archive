import { MasterTableLayout } from '@/components/master/MasterTableLayout';
import { MasterItemList } from '@/components/master/MasterItemList';
import { TagCleanupRow } from '@/components/master/TagCleanupRow';
import { TagCleanupToolbar } from '@/components/master/TagCleanupToolbar';
import { TagCleanupConfirmDialog } from '@/components/master/TagCleanupConfirmDialog';
import { SuccessBanner } from '@/components/common/SuccessBanner';
import { ErrorBanner } from '@/components/common/ErrorBanner';
import { useTagCleanupState } from './MasterTagCleanupPage/useTagCleanupState';
import { FLUSH_PX_MASTER } from '@/utils/safeArea';

/**
 * タグ棚卸し。`佐藤太郎(制服)` のように1つの文字列へ複数の概念が混ざったタグを
 * 機械的に検出し、行ごとに分割先を直してから**チェックした行だけを一括で**適用する。
 *
 * 検出（`suggestSplit`）はクライアント側で完結する（タグは全件取得済み）。
 * 実行は「未存在の分割先を作る → 写像を1リクエストで送る」の2段（→ `useTagCleanupState`）。
 */
export function MasterTagCleanupPage() {
  const s = useTagCleanupState();

  return (
    <div className={`h-full pt-5 ${FLUSH_PX_MASTER}`}>
      <div className='mx-auto flex h-full max-w-5xl flex-col'>
        <div className='min-h-0 flex-1'>
          <MasterTableLayout title='タグ棚卸し' searchValue={s.search} onSearchChange={s.setSearch}>
            <TagCleanupToolbar
              visibleCount={s.visibleRows.length}
              selectedCount={s.selectedCount}
              usageTotal={s.usageTotal}
              trashedTotal={s.trashedTotal}
              allSelected={s.allSelected}
              overLimit={s.overLimit}
              canApply={s.canApply}
              busy={s.busy}
              onToggleAll={s.toggleAll}
              onRun={s.openConfirm}
            />
            <MasterItemList
              isLoading={s.isLoading}
              isEmpty={s.visibleRows.length === 0}
              search={s.search}
              emptyMessage='括弧を含むタグはありません'
            >
              {s.visibleRows.map((row) => (
                <TagCleanupRow
                  key={row.tag.id}
                  tag={row.tag}
                  targets={row.targets}
                  checked={s.selectedIds.has(row.tag.id)}
                  busy={s.busy}
                  options={s.options}
                  onToggle={s.toggleRow}
                  onChangeTargets={s.changeTargets}
                />
              ))}
            </MasterItemList>
          </MasterTableLayout>
        </div>
      </div>

      <TagCleanupConfirmDialog
        open={s.isConfirmOpen}
        rowCount={s.selectedCount}
        usageTotal={s.usageTotal}
        trashedTotal={s.trashedTotal}
        newTagCount={s.newTagCount}
        newCostumes={s.newCostumes}
        busy={s.busy}
        onConfirm={s.apply}
        onCancel={s.closeConfirm}
      />

      <SuccessBanner message={s.message} onDismiss={s.clearMessage} />
      <ErrorBanner error={s.error} onDismiss={s.clearError} />
    </div>
  );
}
