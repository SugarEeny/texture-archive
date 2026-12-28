import { useMemo } from 'react';
import { ArticleDraftsProvider } from '../../contexts/ArticleDraftsProvider';
import { buildExistingArticleSummaries } from '../../utils/articleDrafts/existingArticleSummaries';
import { useEditShellArticleWiring } from './useEditShellArticleWiring';
import { ChevronUp, Inbox } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';
import { useUnsavedChangesGuard } from '../../hooks/useUnsavedChangesGuard';
import { useSyncSidebarTitle } from '../../hooks/useSyncSidebarTitle';
import { useSlotArchiveEntries } from '../../hooks/useSlotArchiveEntries';
import { useEditShellPreviewProps } from './useEditShellPreviewProps';
import { EditSlotTabs } from './EditSlotTabs';
import { useEditFileListModal } from './useEditFileListModal';
import { ShellFrame } from '../content-shell/ShellFrame';
import { ShellTabRow } from '../content-shell/ShellTabRow';
import { ShellFilesButton } from '../content-shell/ShellFilesButton';
import { useEditShellTabs } from './useEditShellTabs';
import { useEditShellPromote } from './useEditShellPromote';
import { PromoteToMainDialog } from '../content-family/PromoteToMainDialog';
import { buildEditShellSlotTabsProps } from './buildEditShellSlotTabsProps';
import { ErrorBanner } from '../common/ErrorBanner';
import { CollectedImportBanner } from '../collected/CollectedImportBanner';
import { useEditCollectedWiring } from '../../hooks/collected/useEditCollectedWiring';
import { ContentCardPreview } from '../common/ContentCardPreview';
import { EditContentShellRightPanel } from './EditContentShellRightPanel';
import { EditContentShellDialogs } from './EditContentShellDialogs';
import { EntitySuggestionsProvider } from '../../contexts/EntitySuggestionsProvider';
import type { EditContentShellProps } from './EditContentShellTypes';
import { useEditShellKeepManifest } from '../../hooks/useEditShellKeepManifest';
import { FLUSH_PX_5_FORM_SHELL } from '../../utils/safeArea';
import { releaseDateLabelOf } from '../../utils/releaseDateLabel';

/**
 * 編集ページの Shell。記事の下書き（ArticleDraftsProvider）は**この外側**に張り、家族の記事（本体が記事なら本体、記事の子）の要約で
 * 初期化する（Scaffold が作品を読み込んでから描くので、読み込み前に空で初期化されない）。
 * 作品が変わったら作り直す（key）ので、別の作品へ移っても下書きの state は残らない
 */
export function EditContentShell(props: EditContentShellProps) {
  const { id, contentTypeId, childVariants } = props.form.content;
  const summaries = useMemo(
    () => buildExistingArticleSummaries({ id, contentTypeId, childVariants }),
    [id, contentTypeId, childVariants]
  );
  return (
    <ArticleDraftsProvider key={id} initialSummaries={summaries}>
      <EditContentShellInner {...props} />
    </ArticleDraftsProvider>
  );
}

function EditContentShellInner({
  form,
  slots,
  page,
  diff: contentDiff,
  previewProps,
  scrollToFirstError,
  compatibleContentTypes,
  platformTypeFilter,
  onCancel,
  extraSectionSlot
}: EditContentShellProps) {
  useSyncSidebarTitle(form.content.id, form.title);
  const articles = useEditShellArticleWiring({ form, slots, page, contentDiff });
  const diff = articles.diff;
  const { setContainerEl, isNarrowMode, isPreviewOpen, setIsPreviewOpen } = useResponsiveLayout();

  const archiveSlotInput = useMemo(
    () => [
      { slotId: 'main', contentId: form.content.id, files: form.content.files },
      ...slots.existingSlots
        .filter((s) => s.kind === 'existing-variant' && s.contentId != null)
        .map((s) => ({ slotId: s.id, contentId: s.contentId!, files: s.files ?? [] }))
    ],
    [form.content.id, form.content.files, slots.existingSlots]
  );
  const archiveEntriesPerSlot = useSlotArchiveEntries(archiveSlotInput);

  const guard = useUnsavedChangesGuard({
    isDirty: diff.hasAnyChanges && !form.isSubmitting,
    collectCarryover: undefined,
    disableCarryover: true
  });

  const previewPropsWithHandlers = useEditShellPreviewProps(
    slots,
    page,
    form.masterData,
    previewProps
  );

  const handleConfirmedWithKeep = useEditShellKeepManifest({
    mainSlotFiles: form.content.files,
    slots,
    archiveEntriesPerSlot,
    onConfirmed: page.handleConfirmed
  });

  const baseTabsProps = buildEditShellSlotTabsProps({ slots, form, page, archiveEntriesPerSlot });
  const fileList = useEditFileListModal(baseTabsProps);
  const slotTabsProps = { ...baseTabsProps, onOpenFileList: fileList.openForActive };
  const cardProps = {
    ...previewPropsWithHandlers,
    onOpenFileList: articles.fileArea ? undefined : fileList.openForActive
  };

  // 採録（?collected= / 「採録から取り込む」）の配線。候補が無ければ何も起きない
  const collected = useEditCollectedWiring({
    form,
    page,
    platformTypeFilter,
    compatibleContentTypes,
    // 日付欄の呼び名。種別を持つのはここ（platformTypeFilter）だけなので、1 回だけ求めて渡す
    releaseDateLabel: releaseDateLabelOf(platformTypeFilter),
    onCollectedDrafts: articles.applyCollectedDrafts
  });
  const shellTabs = useEditShellTabs({ slots, tab: articles.tab, tabs: articles.tabs });
  const promote = useEditShellPromote({
    tabs: shellTabs.tabs,
    form,
    mainLabel: slots.existingSlots.find((s) => s.kind === 'existing-main')?.label ?? null,
    platformTypeFilter,
    hasChanges: diff.hasAnyChanges
  });
  const importButton = (
    <Button
      type='button'
      variant='outline'
      size='sm'
      className='gap-1.5'
      onClick={collected.headerAction.onClick}
      disabled={collected.headerAction.disabled}
    >
      <Inbox className='size-4' />
      {collected.headerAction.label}
    </Button>
  );

  const previewContent = (
    <>
      <div className='px-3 pb-3 shrink-0'>
        <div className='max-w-[320px] mx-auto'>
          <ContentCardPreview {...cardProps} />
        </div>
      </div>
      <div className='flex justify-center py-1.5 shrink-0'>
        <ChevronUp className='w-4 h-4 text-muted-foreground/40' />
      </div>
      <div className='flex-1 min-h-0 flex flex-col overflow-hidden px-3 pb-4'>
        <div className='max-w-[320px] mx-auto w-full flex-1 min-h-0 flex flex-col overflow-hidden'>
          {articles.fileArea ?? <EditSlotTabs {...slotTabsProps} />}
        </div>
      </div>
    </>
  );

  return (
    // 作者 / 出版社の候補ランキングは Shell の下の全セクションへ Context で配る
    // （extraSectionSlot で外から渡された要素もここで render されるため届く）
    <EntitySuggestionsProvider>
      <div className={`h-full flex flex-col overflow-hidden ${FLUSH_PX_5_FORM_SHELL}`}>
        <ErrorBanner
          error={form.error ?? collected.error}
          onDismiss={() => {
            form.setError(null);
            collected.clearError();
          }}
        />
        {collected.banner && (
          <div className='mx-auto w-full max-w-6xl pt-3'>
            <CollectedImportBanner {...collected.banner} />
          </div>
        )}
        <ShellFrame
          containerRef={setContainerEl}
          narrow={isNarrowMode}
          tabRow={
            <ShellTabRow
              tabs={shellTabs.tabs}
              selectedKey={shellTabs.selectedKey}
              variant={isNarrowMode ? 'narrow' : 'wide'}
              trailing={
                isNarrowMode ? (
                  <ShellFilesButton onClick={() => setIsPreviewOpen(true)} />
                ) : (
                  importButton
                )
              }
              {...shellTabs.handlers}
              onPromote={promote.onPromote}
              promoteDisabledReason={promote.promoteDisabledReason}
            />
          }
          left={
            <>
              <div className='px-3 shrink-0'>
                {articles.compactCard ?? <ContentCardPreview {...cardProps} />}
              </div>
              <div className='flex justify-center py-1.5 shrink-0'>
                <ChevronUp className='w-4 h-4 text-muted-foreground/40' />
              </div>
              <div className='px-3 flex-1 min-h-0 flex flex-col overflow-hidden'>
                {articles.fileArea ?? (
                  <EditSlotTabs {...slotTabsProps} articleTab={articles.articleTab} />
                )}
              </div>
            </>
          }
          right={
            <EditContentShellRightPanel
              slots={slots}
              form={form}
              compatibleContentTypes={compatibleContentTypes}
              platformTypeFilter={platformTypeFilter}
              extraSectionSlot={extraSectionSlot}
              diff={diff}
              page={articles.panelPage}
              onCancel={onCancel}
              scrollToFirstError={scrollToFirstError}
              articlePanel={articles.articlePanel}
              footerLeading={articles.footerLeading}
              topSlot={articles.topSlot}
            />
          }
        />
        <EditContentShellDialogs
          page={{ ...page, handleConfirmed: handleConfirmedWithKeep }}
          form={form}
          diff={diff}
          guard={guard}
          isPreviewOpen={isPreviewOpen}
          setIsPreviewOpen={setIsPreviewOpen}
          previewContent={previewContent}
          fileListModal={{ slotId: fileList.slotId, tabs: baseTabsProps, onClose: fileList.close }}
          importAction={importButton}
          articleSections={articles.sheetSections}
          onAddVariant={shellTabs.handlers.onAddVariant}
          collectedDialogProps={collected.dialogProps}
          pickerProps={collected.pickerProps}
          keepInput={{ slots, archiveEntriesPerSlot }}
        />
        <PromoteToMainDialog
          request={promote.dialog.request}
          submitting={promote.dialog.submitting}
          error={promote.dialog.error}
          failedCount={promote.dialog.failedCount}
          onConfirm={promote.dialog.confirm}
          onClose={promote.dialog.close}
        />
      </div>
    </EntitySuggestionsProvider>
  );
}
