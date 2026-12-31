import { useState } from 'react';
import { ItemTitle, ItemDescription } from '@/components/ui/item';
import { MasterTableLayout } from '@/components/master/MasterTableLayout';
import { MasterItemList } from '@/components/master/MasterItemList';
import { MasterItem } from '@/components/master/MasterItem';
import { EntityFormDialog } from '@/components/master/EntityFormDialog/EntityFormDialog';
import type { FieldDef } from '@/components/master/EntityFormDialog/fields';
import { DeleteConfirmDialog } from '@/components/master/DeleteConfirmDialog';
import { useCreatorTypes } from '@/hooks/useCreatorTypes';
import { useMasterEditDelete } from '@/hooks/useMasterEditDelete';
import { CREATOR_TYPE_ID_HINT, isValidCreatorTypeId } from '@/utils/creatorTypeId';
import { ApiError } from '@/services/apiFetch';
import type { CreatorTypeWithUsage } from '@/services/api';
import { FLUSH_PX_MASTER } from '@/utils/safeArea';
import { MASTER_SEARCH_PLACEHOLDER } from '@/utils/masterListFilter';
import { masterDeleteReason } from '@/utils/masterDeleteReason';
import { includesMatch } from '@/utils/kanaMatch';

const CREATE_FIELDS: FieldDef[] = [
  { kind: 'text', key: 'id', label: 'ID', placeholder: 'producer', required: true },
  { kind: 'text', key: 'name', label: '名前', placeholder: 'プロデュース', required: true }
];
/** id は作成後変更不可（サーバも body に id があれば 400）。編集は名前だけ */
const EDIT_FIELDS: FieldDef[] = [CREATE_FIELDS[1]];

const BUILTIN_REASON = '起動時に投入される役割は削除できません';

/** 削除の 409 は「起動時投入」と「使用中」を detail で出し分ける（creatorTypeApi） */
function deleteErrorMessage(err: unknown): string {
  if (err instanceof ApiError && err.status === 409) {
    const d = (err.detail ?? {}) as { builtin?: boolean; usageCount?: number; aliasCount?: number };
    if (d.builtin) return BUILTIN_REASON;
    const parts: string[] = [];
    if (d.usageCount) parts.push(`${d.usageCount} 件の作品`);
    if (d.aliasCount) parts.push(`${d.aliasCount} 件の対応表`);
    if (parts.length > 0) return `${parts.join('と ')}で使われているため削除できません`;
  }
  return err instanceof Error ? err.message : '削除に失敗しました';
}

/**
 * 削除できない理由。起動時投入は使用件数より根本的な理由なので先に出す。
 * 作品での使用中は件数で、対応表での参照はサーバの 409（aliasCount）を {@link deleteErrorMessage} で文言にする
 */
function deleteReason(ct: CreatorTypeWithUsage): string | undefined {
  return ct.builtin ? BUILTIN_REASON : masterDeleteReason(ct.usageCount);
}

export function MasterCreatorTypesPage() {
  const { creatorTypes, isLoading, createCreatorType, updateCreatorType, deleteCreatorType } =
    useCreatorTypes();
  const [search, setSearch] = useState('');
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const { editTarget, openEdit, closeEdit, editActions, deleteTarget, deleteConfirm } =
    useMasterEditDelete<CreatorTypeWithUsage>({
      deleteFn: (ct) => deleteCreatorType(ct.id),
      deleteReason,
      deleteErrorMessage
    });

  const q = search.trim();
  const filtered = creatorTypes.filter((ct) => includesMatch(`${ct.id} ${ct.name}`, q));

  // 失敗は throw して EntityFormDialog に入力を残させる（reset を飛ばす契約）
  const handleCreate = async ({ id, name }: { id: string; name: string }) => {
    if (!isValidCreatorTypeId(id)) {
      setFormError(CREATOR_TYPE_ID_HINT);
      throw new Error(CREATOR_TYPE_ID_HINT);
    }
    try {
      await createCreatorType({ id, name });
      setFormError(null);
      setIsAddOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : '役割の作成に失敗しました');
      throw err;
    }
  };

  const handleUpdate = async ({ name }: { name: string }) => {
    if (!editTarget) return;
    try {
      await updateCreatorType(editTarget.id, { name });
      setFormError(null);
      closeEdit();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : '役割の更新に失敗しました');
      throw err;
    }
  };

  return (
    <div className={`h-full pt-5 ${FLUSH_PX_MASTER}`}>
      <div className='mx-auto flex h-full max-w-5xl flex-col'>
        <div className='flex-1 min-h-0'>
          <MasterTableLayout
            title='役割'
            searchValue={search}
            onSearchChange={setSearch}
            searchPlaceholder={MASTER_SEARCH_PLACEHOLDER}
            onAdd={() => setIsAddOpen(true)}
          >
            <MasterItemList
              isLoading={isLoading}
              isEmpty={filtered.length === 0}
              search={search}
              emptyMessage='役割は登録されていません'
            >
              {filtered.map((ct) => (
                <MasterItem key={ct.id} onOpen={() => openEdit(ct)}>
                  <ItemTitle className='flex flex-wrap items-center gap-2'>
                    {ct.name}
                    <span className='text-xs font-normal text-muted-foreground'>{ct.id}</span>
                    {ct.builtin && (
                      // 起動時投入。削除不可の印（選択中と同じ「面 + 文字色」の pill）
                      <span className='inline-flex h-5.5 items-center rounded-full bg-primary-soft px-2 text-[10px] font-medium text-primary'>
                        既定
                      </span>
                    )}
                  </ItemTitle>
                  <ItemDescription>
                    {ct.usageCount}件{ct.aliasCount > 0 && ` · 対応表 ${ct.aliasCount} 件`}
                  </ItemDescription>
                </MasterItem>
              ))}
            </MasterItemList>
          </MasterTableLayout>
        </div>
      </div>

      <EntityFormDialog
        open={isAddOpen}
        onOpenChange={(open) => {
          setIsAddOpen(open);
          if (!open) setFormError(null);
        }}
        title='役割を追加'
        fields={CREATE_FIELDS}
        mapToSubmit={({ values }) => ({
          id: String(values['id'] ?? '').trim(),
          name: String(values['name'] ?? '').trim()
        })}
        onSubmit={handleCreate}
        error={formError}
      />

      <EntityFormDialog
        key={editTarget?.id ?? 'edit'}
        open={editTarget !== null}
        onOpenChange={(open) => {
          if (!open) {
            closeEdit();
            setFormError(null);
          }
        }}
        title='役割を編集'
        recordId={editTarget?.id}
        fields={EDIT_FIELDS}
        initialValues={(editTarget ?? undefined) as Record<string, unknown> | undefined}
        mapToSubmit={({ values }) => ({ name: String(values['name'] ?? '').trim() })}
        onSubmit={handleUpdate}
        error={formError}
        actions={editActions}
      />

      <DeleteConfirmDialog {...deleteConfirm} entityName={deleteTarget?.name ?? ''} />
    </div>
  );
}
