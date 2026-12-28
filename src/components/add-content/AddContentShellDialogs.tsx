import type { ComponentProps, ReactNode } from 'react';
import { ChevronUp } from 'lucide-react';
import type { TagSuggestion, TagCategory } from '../../services/api';
import { ShellFileSheet } from '../content-shell/ShellFileSheet';
import { ShellMetadataButton } from './ShellMetadataButton';
import type { InsertSection } from '../../utils/articleDrafts/insertSources';
import { ContentCardPreview } from '../common/ContentCardPreview';
import { NewTagDialog } from '../add-purchase/NewTagDialog';
import { MetadataImportDialog } from './metadata-import/MetadataImportDialog';
import { CarryoverDialog } from './carryover/CarryoverDialog';
import { ConfirmCreateDialog } from './ConfirmCreateDialog';
import { ArticleSaveFailedDialog } from './ArticleSaveFailedDialog';
import type { DraftChangeSummary } from '../../utils/articleDrafts/articleDraftSummary';
import { UnsavedChangesModal } from '../common/UnsavedChangesModal';
import { FileSlotTabs } from '../add-purchase/FileSlotTabs';
import { AddFileListModalHost } from './AddFileListModalHost';
import { slotHasContent } from '../../utils/fileSlotContent';

interface Guard {
  isBlocked: boolean;
  destinationKind: 'add-page' | 'other';
  cancel: () => void;
  proceed: () => void;
  proceedWithCarryover: (() => void) | undefined;
}

interface ShellDialogsProps {
  isPreviewOpen: boolean;
  setIsPreviewOpen: (v: boolean) => void;
  previewProps: ComponentProps<typeof ContentCardPreview>;
  filesProps: ComponentProps<typeof FileSlotTabs>;
  /** ファイル一覧モーダル（狭い幅でカードが 2 つ載っても 1 つだけ描く単一ホスト） */
  fileListModal: ComponentProps<typeof AddFileListModalHost>;
  newTagDialog: { open: boolean; name: string } | null;
  tagCategories: TagCategory[];
  allTags: TagSuggestion[];
  handleNewTagConfirm: (
    name: string,
    categoryId: number | null,
    parentIds: number[]
  ) => Promise<void>;
  closeNewTagDialog: () => void;
  isConfirmOpen: boolean;
  setIsConfirmOpen: (v: boolean) => void;
  title: string;
  handleConfirmed: () => void;
  guard: Guard;
  metadataDialogProps: ComponentProps<typeof MetadataImportDialog>;
  /** 採録由来の取り込み。ファイル解析用とは別インスタンス（開閉の状態源が違う） */
  collectedDialogProps: ComponentProps<typeof MetadataImportDialog>;
  carryoverDialogProps: ComponentProps<typeof CarryoverDialog>;
  /** 記事: 確認ダイアログの要約と、保存失敗の再試行確認 */
  articleDialogs: {
    summary: DraftChangeSummary | null;
    failed: ComponentProps<typeof ArticleSaveFailedDialog>;
  };
  /** 記事のタブ中だけ渡す。ファイルのシートが挿入元になる */
  articleSections?: readonly InsertSection[];
  /** 記事のタブの挿入元が空のときの「差分を追加」 */
  onAddVariant?: () => void;
  /** シートのファイル一覧の代わりに出すカード（本体の入口 / 本体が記事のときの `.md` の行） */
  fileArea?: ReactNode;
}

export function AddContentShellDialogs({
  isPreviewOpen,
  setIsPreviewOpen,
  previewProps,
  filesProps,
  fileListModal,
  newTagDialog,
  tagCategories,
  allTags,
  handleNewTagConfirm,
  closeNewTagDialog,
  isConfirmOpen,
  setIsConfirmOpen,
  title,
  handleConfirmed,
  guard,
  metadataDialogProps,
  collectedDialogProps,
  carryoverDialogProps,
  articleDialogs,
  articleSections,
  onAddVariant,
  fileArea
}: ShellDialogsProps) {
  // 取り込みの口はシートの見出しの行へ移すので、ファイル一覧のフッターには渡さない
  const { onOpenMetadata, canOpenImportDialog, ...sheetFilesProps } = filesProps;
  const slotId = filesProps.files.selectedSlotId;
  const importAction = canOpenImportDialog?.(slotId) ? (
    <ShellMetadataButton onClick={() => onOpenMetadata?.(slotId)} />
  ) : undefined;
  return (
    <>
      <ShellFileSheet
        open={isPreviewOpen}
        onOpenChange={setIsPreviewOpen}
        articleSections={articleSections}
        onAddVariant={onAddVariant}
        importAction={importAction}
      >
        <div className='px-3 pb-3 shrink-0'>
          <div className='max-w-[320px] mx-auto'>
            <ContentCardPreview {...previewProps} />
          </div>
        </div>
        <div className='flex justify-center py-1.5 shrink-0'>
          <ChevronUp className='w-4 h-4 text-muted-foreground/40' />
        </div>
        <div className='flex-1 min-h-0 flex flex-col overflow-hidden px-3 pb-4'>
          <div className='max-w-[320px] mx-auto w-full flex-1 min-h-0 flex flex-col overflow-hidden'>
            {fileArea ?? <FileSlotTabs {...sheetFilesProps} />}
          </div>
        </div>
      </ShellFileSheet>
      {/* NewTagDialog より先に置く: UnifiedModal は同じ z-index なので、
          未登録タグから開く新規タグ作成が DOM 順で前面に来るようにする */}
      <AddFileListModalHost {...fileListModal} />
      <MetadataImportDialog {...metadataDialogProps} />
      <MetadataImportDialog {...collectedDialogProps} />
      <CarryoverDialog {...carryoverDialogProps} />
      <NewTagDialog
        open={newTagDialog?.open ?? false}
        initialName={newTagDialog?.name ?? ''}
        categories={tagCategories}
        allTags={allTags}
        onConfirm={handleNewTagConfirm}
        onCancel={closeNewTagDialog}
      />
      <ConfirmCreateDialog
        open={isConfirmOpen}
        onOpenChange={setIsConfirmOpen}
        title={title}
        hasFiles={filesProps.files.fileSlots.some(slotHasContent)}
        onConfirm={handleConfirmed}
        articleSummary={articleDialogs.summary}
      />
      <ArticleSaveFailedDialog {...articleDialogs.failed} />
      <UnsavedChangesModal
        open={guard.isBlocked}
        destinationKind={guard.destinationKind}
        onCancel={guard.cancel}
        onLeave={guard.proceed}
        onLeaveWithCarryover={guard.proceedWithCarryover ?? (() => {})}
      />
    </>
  );
}
