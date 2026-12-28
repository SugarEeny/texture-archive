import type { ComponentProps, ReactNode } from 'react';
import type { BookmarkCarryPreviewInput } from '../../hooks/pageBase/buildBookmarkCarryPreviewInput';
import type { EditShellFormLike, EditShellPageLike } from './EditContentShellTypes';
import { EditConfirmModal } from './EditConfirmModal';
import { UnsavedChangesModal } from '../common/UnsavedChangesModal';
import { ShellFileSheet } from '../content-shell/ShellFileSheet';
import type { ContentDiffWithArticles } from '../../utils/articleDrafts/withArticleDiff';
import type { InsertSection } from '../../utils/articleDrafts/insertSources';
import { NewTagDialog } from '../add-purchase/NewTagDialog';
import { MetadataImportDialog } from '../add-content/metadata-import/MetadataImportDialog';
import { EditFileListModalHost } from './EditFileListModalHost';
import { CollectedPickerDialog } from '../collected/CollectedPickerDialog';

interface DialogsProps {
  page: Pick<
    EditShellPageLike,
    'isConfirmOpen' | 'setIsConfirmOpen' | 'handleConfirmed' | 'thumbnailPreview'
  >;
  form: Pick<
    EditShellFormLike,
    | 'isSubmitting'
    | 'newTagDialog'
    | 'handleNewTagConfirm'
    | 'closeNewTagDialog'
    | 'tagCategories'
    | 'allTags'
    | 'content'
    | 'masterData'
  >;
  diff: ContentDiffWithArticles;
  guard: { isBlocked: boolean; cancel: () => void; proceed: () => void };
  isPreviewOpen: boolean;
  setIsPreviewOpen: (v: boolean) => void;
  previewContent: ReactNode;
  /** ファイル一覧モーダル（狭い幅で EditSlotTabs が 2 つ載っても 1 つだけ描く単一ホスト） */
  fileListModal: ComponentProps<typeof EditFileListModalHost>;
  /** SP のファイルのシートの見出しの行に置く「採録から取り込む」 */
  importAction?: ReactNode;
  /** 記事のタブ中だけ渡す。ファイルのシートが挿入元になる */
  articleSections?: readonly InsertSection[];
  /** 記事のタブの挿入元が空のときの「差分を追加」 */
  onAddVariant?: () => void;
  /** 採録由来の取り込み（`?collected=` / 「採録から取り込む」） */
  collectedDialogProps: ComponentProps<typeof MetadataImportDialog>;
  pickerProps: ComponentProps<typeof CollectedPickerDialog>;
  /** 確認モーダルがブックマークの行方を問い合わせる元（確定の keep と同じ入力） */
  keepInput: Pick<BookmarkCarryPreviewInput, 'slots' | 'archiveEntriesPerSlot'>;
}

export function EditContentShellDialogs({
  page,
  form,
  diff,
  guard,
  isPreviewOpen,
  setIsPreviewOpen,
  previewContent,
  fileListModal,
  importAction,
  articleSections,
  onAddVariant,
  collectedDialogProps,
  pickerProps,
  keepInput
}: DialogsProps) {
  return (
    <>
      <EditConfirmModal
        open={page.isConfirmOpen}
        onOpenChange={page.setIsConfirmOpen}
        diff={diff}
        thumbnail={{
          before: form.content.thumbnailUrl ?? null,
          after: page.thumbnailPreview || null
        }}
        platforms={form.masterData.platforms}
        onConfirm={page.handleConfirmed}
        isSubmitting={form.isSubmitting}
        carryInput={{
          ...keepInput,
          contentId: form.content.id,
          contentTypeId: form.content.contentTypeId,
          mainSlotFiles: form.content.files
        }}
      />
      <UnsavedChangesModal
        open={guard.isBlocked}
        destinationKind='other'
        onCancel={guard.cancel}
        onLeave={guard.proceed}
        onLeaveWithCarryover={guard.proceed}
      />
      {/* 採録ダイアログから未登録タグを作る口。追加側にはあったが編集側に無かった（NewTagDialog より先に置く） */}
      <EditFileListModalHost {...fileListModal} />
      <MetadataImportDialog {...collectedDialogProps} />
      <CollectedPickerDialog {...pickerProps} />
      {form.handleNewTagConfirm && form.closeNewTagDialog && (
        <NewTagDialog
          open={form.newTagDialog?.open ?? false}
          initialName={form.newTagDialog?.name ?? ''}
          categories={form.tagCategories}
          allTags={form.allTags}
          onConfirm={form.handleNewTagConfirm}
          onCancel={form.closeNewTagDialog}
        />
      )}
      <ShellFileSheet
        open={isPreviewOpen}
        onOpenChange={setIsPreviewOpen}
        articleSections={articleSections}
        onAddVariant={onAddVariant}
        importAction={importAction}
      >
        {previewContent}
      </ShellFileSheet>
    </>
  );
}
