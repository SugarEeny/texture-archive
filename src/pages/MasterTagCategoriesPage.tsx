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
import { MASTER_SEARCH_PLACEHOLDER } from '@/utils/masterListFilter';
import { countSortChoices, textSortChoices } from '@/utils/masterSort';

const SORT_OPTIONS = [...textSortChoices('name', '名前'), ...countSortChoices('tagCount', 'タグ')];

export function MasterTagCategoriesPage() {
  const {
    refreshAfterImport,
    filteredCategories,
    csvSelection,
    sorted,
    sortKey,
    sortDir,
    setSort,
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
            actions={
              <MasterCsvButton
                kind='tag-categories'
                onImported={refreshAfterImport}
                selection={csvSelection}
              />
            }
            searchValue={categorySearch}
            onSearchChange={setCategorySearch}
            searchPlaceholder={MASTER_SEARCH_PLACEHOLDER}
            onAdd={() => setIsAddCatOpen(true)}
            sortControl={
              <MasterSortSelect
                options={SORT_OPTIONS}
                sortKey={sortKey as string | null}
                sortDir={sortDir}
                onChange={setSort}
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
        onSubmit={async (data) => {
          await createCategory(data);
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
        initialValues={editTarget ?? undefined}
        actions={editActions}
        onSubmit={async (data) => {
          await updateCategory(editTarget!.id, data);
          closeEdit();
        }}
      />

      <DeleteConfirmDialog {...deleteConfirm} entityName={deleteTarget?.name ?? ''} />
    </div>
  );
}
