import { Merge, Tag } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { MasterTableLayout } from '@/components/master/MasterTableLayout';
import { MasterVirtualItemList } from '@/components/master/MasterVirtualItemList';
import { TagMasterRow } from '@/components/master/TagMasterRow';
import { MasterSortSelect } from '@/components/master/MasterSortSelect';
import { TagFormDialog } from '@/components/master/TagFormDialog';
import { DeleteConfirmDialog } from '@/components/master/DeleteConfirmDialog';
import { TagRemapDialog } from '@/components/master/TagRemapDialog';
import { MasterCsvButton } from '@/components/master/csv/MasterCsvButton';
import { MasterFilterButton } from '@/components/master/filter/MasterFilterButton';
import { MasterFilterChips } from '@/components/master/filter/MasterFilterChips';
import {
  MASTER_FILTER_CONTENT,
  masterFilterFrame
} from '@/components/master/filter/masterFilterFrame';
import { useMasterEditDelete } from '@/hooks/useMasterEditDelete';
import { useTagsState } from './MasterTagsPage/useTagsState';
import { useTagSubmitHandlers } from './MasterTagsPage/useTagSubmitHandlers';
import type { TagDetail } from '@/services/api';
import { FLUSH_PX_MASTER } from '@/utils/safeArea';
import { MASTER_SEARCH_PLACEHOLDER } from '@/utils/masterListFilter';
import { consumeModalHistoryEntry } from '@/utils/modalHistoryStack';
import { cn } from '@/lib/utils';
import { countSortChoices, textSortChoices } from '@/utils/masterSort';

const SORT_OPTIONS = [
  ...textSortChoices('name', '名前'),
  // 行の件数と同じ一覧基準（ゴミ箱・バリアントを除く）で並べる
  ...countSortChoices('contentCount', '件数')
];

export function MasterTagsPage() {
  const navigate = useNavigate();
  const {
    refreshAfterImport,
    categories,
    tags,
    isLoading,
    createTag,
    updateTag,
    deleteTag,
    tagSearch,
    setTagSearch,
    isFilterOpen,
    setIsFilterOpen,
    isAddTagOpen,
    setIsAddTagOpen,
    remapTagTarget,
    setRemapTagTarget,
    previewTagRemap,
    applyTagRemap,
    filterDefs,
    filter,
    count,
    csvSelection,
    sorted,
    sortKey,
    sortDir,
    setSort,
    getCategoryName
  } = useTagsState();
  // タグは使用中でも削除できる（紐付けが外れるだけ）ので、削除できない理由（deleteReason）は無い。
  // 代わりに削除確認で、紐付けが解除される件数を伝える
  const { editTarget, openEdit, closeEdit, editActions, deleteTarget, deleteConfirm } =
    useMasterEditDelete<TagDetail>({
      deleteFn: (t) => deleteTag(t.id),
      // 統合・分割は別のダイアログ。編集を閉じてから開く（未保存の入力は捨てる）
      menu: (t, { closeEdit: closeEditDialog }) => [
        // 閲覧用のタグページ（/tags/:id）へ。編集を閉じてから移る（未保存の入力は捨てる）。
        // 戻る用に積んだ履歴は遷移先で置き換える（巻き戻しの go と遷移を競合させない）
        {
          label: 'タグのページを開く',
          icon: Tag,
          onSelect: () => {
            closeEditDialog();
            navigate(`/tags/${t.id}`, { replace: consumeModalHistoryEntry() });
          }
        },
        {
          label: '統合・分割…',
          icon: Merge,
          onSelect: () => {
            closeEditDialog();
            setRemapTagTarget(t);
          }
        }
      ]
    });

  const { handleAddSubmit, handleEditSubmit } = useTagSubmitHandlers({
    createTag,
    updateTag,
    setIsAddTagOpen,
    editTarget,
    closeEdit
  });

  return (
    <div className={cn('h-full pt-5', FLUSH_PX_MASTER, masterFilterFrame(isFilterOpen))}>
      <div className={MASTER_FILTER_CONTENT}>
        <div className='flex-1 min-h-0'>
          <MasterTableLayout
            title='タグ情報'
            count={count}
            actions={
              <MasterCsvButton
                kind='tags'
                onImported={refreshAfterImport}
                selection={csvSelection}
              />
            }
            searchValue={tagSearch}
            onSearchChange={setTagSearch}
            searchPlaceholder={MASTER_SEARCH_PLACEHOLDER}
            onAdd={() => setIsAddTagOpen(true)}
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
                values={filter.values}
                setValue={filter.setValue}
                toggleMulti={filter.toggleMulti}
                clearAll={filter.clearAll}
                activeCount={filter.activeCount}
                open={isFilterOpen}
                onOpenChange={setIsFilterOpen}
              />
            }
          >
            <MasterFilterChips
              chips={filter.chips}
              onClear={filter.clear}
              onClearAll={filter.clearAll}
            />
            <MasterVirtualItemList
              items={sorted as unknown as TagDetail[]}
              keyOf={(t) => t.id}
              isLoading={isLoading}
              search={tagSearch}
              hasActiveFilters={filter.activeCount > 0}
              renderItem={(t) => (
                <TagMasterRow
                  tag={t}
                  categoryName={getCategoryName(t.categoryId)}
                  onOpen={() => openEdit(t)}
                />
              )}
            />
          </MasterTableLayout>
        </div>
      </div>

      <TagFormDialog
        open={isAddTagOpen}
        onOpenChange={setIsAddTagOpen}
        title='タグを追加'
        categories={categories}
        allTags={tags}
        onSubmit={handleAddSubmit}
      />

      <TagFormDialog
        key={editTarget?.id ?? 'tag-edit'}
        open={editTarget !== null}
        onOpenChange={(open) => {
          if (!open) closeEdit();
        }}
        title='タグを編集'
        categories={categories}
        allTags={tags}
        initialValues={
          editTarget
            ? {
                id: editTarget.id,
                name: editTarget.name,
                categoryId: editTarget.categoryId,
                primaryParentId: editTarget.primaryParentId,
                parentIds: editTarget.parentIds,
                aliases: editTarget.aliases,
                iconPath: editTarget.iconPath,
                adult: editTarget.adult
              }
            : undefined
        }
        actions={editActions}
        onSubmit={handleEditSubmit}
      />

      {/* 元タグが決まって初めて開ける操作なので、対象がある時だけマウントする */}
      {remapTagTarget && (
        <TagRemapDialog
          key={remapTagTarget.id}
          open
          onOpenChange={(open) => {
            if (!open) setRemapTagTarget(null);
          }}
          fromTag={remapTagTarget}
          categories={categories}
          allTags={tags}
          onPreview={previewTagRemap}
          onApply={applyTagRemap}
        />
      )}

      <DeleteConfirmDialog
        {...deleteConfirm}
        entityName={deleteTarget?.name ?? ''}
        usageCount={deleteTarget?.usageCount}
        trashedCount={deleteTarget?.trashedCount}
      />
    </div>
  );
}
