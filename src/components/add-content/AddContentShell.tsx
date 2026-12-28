import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import type { ComponentProps } from 'react';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';
import { scrollToFirstError } from './scrollToFirstError';
import { buildVariantPreviewProps } from './buildVariantPreviewProps';
import { ContentPreviewAndFiles } from './ContentPreviewAndFiles';
import { ShellFrame } from '../content-shell/ShellFrame';
import { ShellTabRow } from '../content-shell/ShellTabRow';
import { addShellTrailing } from './addShellTrailing';
import { useAddShellTabs } from './useAddShellTabs';
import { useAddShellGuard } from './useAddShellGuard';
import { AddContentShellRightPanel } from './AddContentShellRightPanel';
import { useAddFileListModal } from './useAddFileListModal';
import { AddContentShellDialogs } from './AddContentShellDialogs';
import { useMetadataImportWiring } from '../../hooks/fileMetadata/useMetadataImportWiring';
import { useTitleCarryoverWiring } from '../../hooks/carryover/useTitleCarryoverWiring';
import { useAddCollectedWiring } from '../../hooks/collected/useAddCollectedWiring';
import { CarryoverCandidateList } from './carryover/CarryoverCandidateList';
import { AddShellBanners } from './AddShellBanners';
import { ContentTypeHintContext } from '../../contexts/ContentTypeHintContext';
import { ContentCardPreview } from '../common/ContentCardPreview';
import { EntitySuggestionsProvider } from '../../contexts/EntitySuggestionsProvider';
import type { AddContentShellProps } from './AddContentShellTypes';
import { FLUSH_PX_5_FORM_SHELL } from '../../utils/safeArea';
import { releaseDateLabelOf } from '../../utils/releaseDateLabel';
import { ArticleDraftsProvider } from '../../contexts/ArticleDraftsProvider';
import { useApplyCollectedDrafts } from '../../hooks/articleDrafts/useApplyCollectedDrafts';
import { useAddShellArticleWiring } from './useAddShellArticleWiring';
import { useRestoredArticleDrafts } from '../../hooks/articleDrafts/useRestoredArticleDrafts';

/**
 * 追加ページの Shell。記事の下書き（ArticleDraftsProvider）は**この外側**に張る:
 * Provider より外に状態を置かず、内側は一覧側の Context だけを読むので、打鍵で内側は再レンダーされない
 */
export function AddContentShell(props: AddContentShellProps) {
  const restored = useRestoredArticleDrafts();
  return (
    <ArticleDraftsProvider restored={restored}>
      <AddContentShellInner {...props} />
    </ArticleDraftsProvider>
  );
}

function AddContentShellInner({
  form,
  files,
  page,
  handlers,
  previewProps,
  extraDirty,
  errorFieldOrder,
  errorFieldIds,
  platformKind,
  compatibleContentTypes,
  mainFormSlot
}: AddContentShellProps) {
  const navigate = useNavigate();
  const { setContainerEl, isNarrowMode, isPreviewOpen, setIsPreviewOpen } = useResponsiveLayout();

  const selectedSlot = page.selectedSlot;

  // 日付欄の呼び名。種別を持つのはここ（platformKind）だけなので、1 回だけ求めて下流へ文字列で流す
  const releaseDateLabel = releaseDateLabelOf(platformKind);

  const applyCollectedDrafts = useApplyCollectedDrafts();
  // 採録（?collected=）の配線。無ければ何も起きない
  const collected = useAddCollectedWiring({
    form,
    files,
    page,
    platformKind,
    releaseDateLabel,
    onCollectedDrafts: applyCollectedDrafts
  });

  const articles = useAddShellArticleWiring({
    form,
    files,
    page,
    collectedFileSets: collected.fileSets
  });
  const { tab, articleTab, collectCarryoverDrafts } = articles;
  const shellTabs = useAddShellTabs({ files, tab, tabs: articles.tabs });

  const guard = useAddShellGuard({
    form,
    files,
    page,
    extraDirty,
    articlesDirty: articles.dirty,
    collectCarryoverDrafts
  });

  const { validateForConfirm } = articles;
  const handleOpenConfirm = useCallback(() => {
    // 記事の検証が先。落ちたら確認を開かない
    if (!validateForConfirm()) return;
    page.handleOpenConfirm(() =>
      tab.scrollWhenClosed(() =>
        scrollToFirstError(form.formErrors, errorFieldOrder, errorFieldIds)
      )
    );
  }, [page, validateForConfirm, tab, form.formErrors, errorFieldOrder, errorFieldIds]);

  const metadataImport = useMetadataImportWiring({
    form,
    fileSlots: files.fileSlots,
    compatibleContentTypes,
    creatorTypes: form.masterData?.creatorTypes ?? [],
    masterData: form.masterData,
    updateSlot: files.updateSlot,
    releaseDateLabel
  });

  // ここは追加3画面だけが通る合流点。編集側は EditContentShell を通るので、
  // 引き継ぎ機能を「追加画面のみ」に閉じるのに追加のガードが要らない
  const carryover = useTitleCarryoverWiring({
    form,
    platformKind,
    masterData: form.masterData,
    compatibleContentTypes
  });

  const fileList = useAddFileListModal(files);
  const filesProps = {
    files,
    fileList,
    onClearFiles: handlers.handleClearSlot,
    onPreviewFile: handlers.handlePreviewFile,
    onRemoveFile: handlers.handleRemoveFile,
    onOpenMetadata: metadataImport.openFor,
    canOpenImportDialog: metadataImport.canOpenImportDialog
  };

  // 左列は選択中のスロットのファイルだけ。取り込みの口はタブ行の右端 / SP はシートの見出しの行
  const { onOpenMetadata, canOpenImportDialog, ...leftFilesProps } = filesProps;
  const trailing = addShellTrailing({
    narrow: isNarrowMode,
    onShowFiles: () => setIsPreviewOpen(true),
    onOpenMetadata:
      !tab.open && canOpenImportDialog(selectedSlot.id)
        ? () => onOpenMetadata(selectedSlot.id)
        : undefined
  });

  const basePreviewProps =
    selectedSlot.type === 'variant'
      ? buildVariantPreviewProps(selectedSlot, form.masterData)
      : previewProps;

  const previewPropsWithHandlers: ComponentProps<typeof ContentCardPreview> = {
    ...basePreviewProps,
    thumbnailPreview: handlers.activePreviewUrl || (selectedSlot?.thumbnailPreview ?? ''),
    onSetThumbnail: handlers.handleSetThumbnailFromCard,
    onClearThumbnail: handlers.handleClearThumbnail,
    // 記事の行などファイル欄が差し替わっている間は一覧から選ばせない
    onOpenFileList: articles.fileArea ? undefined : fileList.openForSelected
  };

  return (
    // 作者 / 出版社の候補ランキングは Shell の下の全セクションへ Context で配る
    // （mainFormSlot / extraSectionSlot で外から渡された要素もここで render されるため届く）
    <EntitySuggestionsProvider refreshKey={page.savedCount}>
      <ContentTypeHintContext.Provider value={articles.contentTypeHint}>
        <div className={`h-full flex flex-col overflow-hidden ${FLUSH_PX_5_FORM_SHELL}`}>
          <AddShellBanners
            error={form.error ?? collected.error}
            onDismissError={() => {
              form.setError(null);
              collected.clearError();
            }}
            successMessage={page.successMessage}
            onDismissSuccess={() => page.setSuccessMessage(null)}
            collectedBanner={collected.banner}
            errorAction={form.errorAction}
          />
          <form onSubmit={(e) => e.preventDefault()} className='flex flex-1 overflow-hidden'>
            <ShellFrame
              containerRef={setContainerEl}
              narrow={isNarrowMode}
              tabRow={
                <ShellTabRow
                  tabs={shellTabs.tabs}
                  selectedKey={shellTabs.selectedKey}
                  variant={isNarrowMode ? 'narrow' : 'wide'}
                  trailing={trailing}
                  {...shellTabs.handlers}
                />
              }
              left={
                <ContentPreviewAndFiles
                  previewProps={previewPropsWithHandlers}
                  filesProps={leftFilesProps}
                  articleTab={articleTab}
                  fileArea={articles.fileArea}
                />
              }
              right={
                <AddContentShellRightPanel
                  selectedSlot={page.selectedSlot}
                  masterData={form.masterData!}
                  variantErrors={form.variantErrors}
                  clearVariantError={form.clearVariantError}
                  updateSlot={files.updateSlot}
                  setSelectedSlotId={files.setSelectedSlotId}
                  tags={form.tags}
                  allTags={form.allTags}
                  tagCategories={form.tagCategories}
                  mainFormSlot={() =>
                    mainFormSlot({
                      carryoverSlot: <CarryoverCandidateList {...carryover.listProps} />
                    })
                  }
                  isSubmitting={form.isSubmitting}
                  onCancel={() => navigate('/contents')}
                  onSubmit={handleOpenConfirm}
                  articlePanel={articles.articlePanel}
                  footerLeading={articles.footerLeading}
                  topSlot={articles.topSlot}
                  isDirty={guard.isDirty}
                />
              }
            />
          </form>
          <AddContentShellDialogs
            isPreviewOpen={isPreviewOpen}
            setIsPreviewOpen={setIsPreviewOpen}
            previewProps={previewPropsWithHandlers}
            filesProps={filesProps}
            fileListModal={{ state: fileList.state, files, onClose: fileList.close }}
            newTagDialog={form.newTagDialog}
            tagCategories={form.tagCategories}
            allTags={form.allTags}
            handleNewTagConfirm={form.handleNewTagConfirm}
            closeNewTagDialog={form.closeNewTagDialog}
            isConfirmOpen={page.isConfirmOpen}
            setIsConfirmOpen={page.setIsConfirmOpen}
            title={form.title}
            handleConfirmed={page.handleConfirmed}
            guard={guard}
            metadataDialogProps={metadataImport.dialogProps}
            collectedDialogProps={collected.dialogProps}
            carryoverDialogProps={carryover.dialogProps}
            articleDialogs={{
              summary: articles.confirmSummary,
              failed: articles.failedDialogProps
            }}
            articleSections={articles.sheetSections}
            fileArea={articles.fileArea}
            onAddVariant={shellTabs.handlers.onAddVariant}
          />
        </div>
      </ContentTypeHintContext.Provider>
    </EntitySuggestionsProvider>
  );
}
