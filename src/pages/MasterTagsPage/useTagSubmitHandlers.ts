import type { SubmitData } from '@/hooks/useTagFormState';
import type { TagDetail } from '@/services/api';
import type { useTagsState } from './useTagsState';

type TagsState = ReturnType<typeof useTagsState>;

interface Params {
  createTag: TagsState['createTag'];
  updateTag: TagsState['updateTag'];
  setIsAddTagOpen: TagsState['setIsAddTagOpen'];
  editTarget: TagDetail | null;
  closeEdit: () => void;
}

/** タグの追加・編集ダイアログの保存。フォームの送信内容を API の入力へ詰め替え、成功したら閉じる */
export function useTagSubmitHandlers({
  createTag,
  updateTag,
  setIsAddTagOpen,
  editTarget,
  closeEdit
}: Params) {
  async function handleAddSubmit(data: SubmitData) {
    await createTag({
      name: data.name,
      categoryId: data.categoryId,
      parentIds: data.parentIds,
      primaryParentId: data.primaryParentId,
      adult: data.adult,
      // 作成に「未指定 = 現状維持」は無いので素通しでよい（サーバーが未指定を空扱いにする）
      aliases: data.aliases
    });
    setIsAddTagOpen(false);
  }

  async function handleEditSubmit(data: SubmitData) {
    // 編集ダイアログは editTarget がある間だけ開いている
    if (!editTarget) return;
    await updateTag(
      editTarget.id,
      // 画像だけの変更なら PUT は不要
      data.fieldsChanged
        ? {
            title: data.name,
            categoryId: data.categoryId,
            primaryParentId: data.primaryParentId,
            parentIds: data.parentIds,
            adult: data.adult,
            // 別名を触っていなければキーごと落とす。`?? []` 等で埋めると既存の別名が全消しになる
            ...(data.aliases !== undefined && { aliases: data.aliases })
          }
        : null,
      data.image
    );
    closeEdit();
  }

  return { handleAddSubmit, handleEditSubmit };
}
