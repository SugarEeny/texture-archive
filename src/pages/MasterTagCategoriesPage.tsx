import { ItemTitle, ItemDescription } from '@/components/ui/item';
import { MasterTableLayout } from '@/components/master/MasterTableLayout';
import { MasterCsvButton } from '@/components/master/csv/MasterCsvButton';
import { MasterItemList } from '@/components/master/MasterItemList';
import { MasterItem } from '@/components/master/MasterItem';
import { MasterSortSelect } from '@/components/master/MasterSortSelect';
import { TagCategoryFormDialog } from '@/components/master/TagCategoryFormDialog';
import { DeleteConfirmDialog } from '@/components/master/DeleteConfirmDialog';
import { useMasterEditDelete } from '@/hooks/useMasterEditDelete';
import { masterDeleteReason } from '@/utils/masterDeleteReason';
import { useTagCategoriesState } from './MasterTagsPage/useTagCategoriesState';
import type { TagCategoryWithCount } from '@/services/api';
import { FLUSH_PX_MASTER } from '@/utils/safeArea';

const SORT_OPTIONS = [
  { key: 'name', label: '名前順' },
  { key: 'tagCount', label: 'タグ件数順' }
];

export function MasterTagCategoriesPage() {
  const {
    refreshAfterImport,
    filteredCategories,
    sorted,
    sortKey,
    sortDir,
    toggleSort,
    isLoading,
    createCategory,
    updateCategory,
    deleteCategory,
    categorySearch,
    setCategorySearch,
    isAddCatOpen,
    setIsAddCatOpen
  } = useTagCategoriesState();
  const { editTarget, openEdit, closeEdit, editActions, deleteTarget, deleteConfirm } =
    useMasterEditDelete<TagCategoryWithCount>({
      deleteFn: (c) => deleteCategory(c.id),
      deleteReason: (c) => masterDeleteReason(c.tagCount, 'タグ')
    });

  return (
    <div className={`h-full pt-5 ${FLUSH_PX_MASTER}`}>
      <div className='mx-auto flex h-full max-w-5xl flex-col'>
        <div className='flex-1 min-h-0'>
          <MasterTableLayout
            title='タグカテゴリー'
            actions={<MasterCsvButton kind='tag-categories' onImported={refreshAfterImport} />}
            searchValue={categorySearch}
            onSearchChange={setCategorySearch}
            onAdd={() => setIsAddCatOpen(true)}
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
              isEmpty={filteredCategories.length === 0}
              search={categorySearch}
            >
              {(sorted as unknown as TagCategoryWithCount[]).map((c) => (
                <MasterItem key={c.id} onOpen={() => openEdit(c)}>
                  <ItemTitle>{c.name}</ItemTitle>
                  <ItemDescription>{c.tagCount}件</ItemDescription>
                </MasterItem>
              ))}
            </MasterItemList>
          </MasterTableLayout>
        </div>
      </div>

      <TagCategoryFormDialog
        open={isAddCatOpen}
        onOpenChange={setIsAddCatOpen}
        title='カテゴリーを追加'
        onSubmit={async ({ name }) => {
          await createCategory(name);
          setIsAddCatOpen(false);
        }}
      />

      <TagCategoryFormDialog
        key={editTarget?.id ?? 'cat-edit'}
        open={editTarget !== null}
        onOpenChange={(open) => {
          if (!open) closeEdit();
        }}
        title='カテゴリーを編集'
        initialValues={editTarget ? { name: editTarget.name } : undefined}
        actions={editActions}
        onSubmit={async ({ name }) => {
          await updateCategory(editTarget!.id, name);
          closeEdit();
        }}
      />

      <DeleteConfirmDialog {...deleteConfirm} entityName={deleteTarget?.name ?? ''} />
    </div>
  );
}
