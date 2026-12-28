import { Merge, Tag } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { ItemTitle, ItemDescription } from '@/components/ui/item';
import { MasterTableLayout } from '@/components/master/MasterTableLayout';
import { MasterItemList } from '@/components/master/MasterItemList';
import { AdultTag } from '@/components/common/AdultTag';
import { MasterItem } from '@/components/master/MasterItem';
import { MasterRowIcon } from '@/components/master/MasterRowIcon';
import { TagImage } from '@/components/tags/TagImage';
import { MasterSortSelect } from '@/components/master/MasterSortSelect';
import { TagFilterModal } from '@/components/master/TagFilterModal';
import { TagFormDialog } from '@/components/master/TagFormDialog';
import { DeleteConfirmDialog } from '@/components/master/DeleteConfirmDialog';
import { TagRemapDialog } from '@/components/master/TagRemapDialog';
import { MasterCsvButton } from '@/components/master/csv/MasterCsvButton';
import { useMasterEditDelete } from '@/hooks/useMasterEditDelete';
import { useTagsState } from './MasterTagsPage/useTagsState';
import { useTagSubmitHandlers } from './MasterTagsPage/useTagSubmitHandlers';
import type { TagDetail } from '@/services/api';
import { FLUSH_PX_MASTER } from '@/utils/safeArea';
import { consumeModalHistoryEntry } from '@/utils/modalHistoryStack';

const SORT_OPTIONS = [
  { key: 'name', label: '名前順' },
  // 行の件数と同じ一覧基準（ゴミ箱・バリアントを除く）で並べる
  { key: 'contentCount', label: '使用件数順' }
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
    filteredTags,
    sorted,
    sortKey,
    sortDir,
    toggleSort,
    getCategoryName,
    selectedCategory,
    setSelectedCategory,
    adultFilter,
    setAdultFilter,
    clearFilters,
    activeFilterLabel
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
    <div className={`h-full pt-5 ${FLUSH_PX_MASTER}`}>
      <div className='mx-auto flex h-full max-w-5xl flex-col'>
        <div className='flex-1 min-h-0'>
          <MasterTableLayout
            title='タグ情報'
            actions={<MasterCsvButton kind='tags' onImported={refreshAfterImport} />}
            searchValue={tagSearch}
            onSearchChange={setTagSearch}
            onAdd={() => setIsAddTagOpen(true)}
            onFilter={() => setIsFilterOpen(true)}
            activeFilterLabel={activeFilterLabel}
            onFilterClear={clearFilters}
            sortControl={
              <MasterSortSelect
                options={SORT_OPTIONS}
                sortKey={sortKey as string | null}
                sortDir={sortDir}
                onToggle={toggleSort}
              />
            }
          >
            <MasterItemList
              isLoading={isLoading}
              isEmpty={filteredTags.length === 0}
              search={tagSearch}
            >
              {(sorted as unknown as TagDetail[]).map((t) => (
                <MasterItem
                  key={t.id}
                  onOpen={() => openEdit(t)}
                  leading={
                    <MasterRowIcon>
                      <TagImage
                        tagId={t.id}
                        iconPath={t.iconPath}
                        className='size-full rounded-none'
                      />
                    </MasterRowIcon>
                  }
                >
                  <ItemTitle className='max-w-full'>
                    <span className='min-w-0 truncate'>{t.name}</span>
                    {t.adult && <AdultTag />}
                  </ItemTitle>
                  <ItemDescription>
                    {getCategoryName(t.categoryId)}
                    {'　'}
                    {t.contentCount ?? 0}件
                  </ItemDescription>
                </MasterItem>
              ))}
            </MasterItemList>
          </MasterTableLayout>
        </div>
      </div>

      <TagFilterModal
        open={isFilterOpen}
        onOpenChange={setIsFilterOpen}
        categories={categories}
        selectedCategory={selectedCategory}
        onSelect={setSelectedCategory}
        adultFilter={adultFilter}
        onAdultChange={setAdultFilter}
      />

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
