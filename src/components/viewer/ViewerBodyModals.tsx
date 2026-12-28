import { useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { ViewerListModal } from './list/ViewerListModal';
import { ViewerThumbnailGrid } from './list/ViewerThumbnailGrid';
import { ViewerBookmarkListBody } from './list/ViewerBookmarkListBody';
import { ViewerTocListBody } from './list/ViewerTocListBody';
import { ViewerAttributeListBody } from './list/ViewerAttributeListBody';
import { ViewerDiffListBody } from './list/ViewerDiffListBody';
import { useVariantSwitchNavigation } from '../../hooks/viewer/useVariantSwitchNavigation';
import { spansMultipleContents } from '../../utils/diffGroups';
import { ViewerSettingsDialog } from './ViewerSettingsDialog';
import { ViewerCompletionOverlay } from './ViewerCompletionOverlay';
import { ViewerVariantModal } from './ViewerVariantModal';
import { ViewerPageInfoModal } from './ViewerPageInfoModal';
import { ViewerPageAttributeModal } from './ViewerPageAttributeModal';
import { ViewerDirectionSuggestionBar } from './ViewerDirectionSuggestionBar';
import { useContentReadingDirection } from '../../hooks/viewer/useContentReadingDirection';
import type { ContentDetail } from '../../types/ui';
import type { ViewerSurfaceSettings } from '../../types/viewer';
import type { useViewerOrchestrator } from '../../hooks/viewer/useViewerOrchestrator';
import type { useViewerModals } from '../../hooks/viewer/useViewerModals';
import type { useViewerBookmarks } from '../../hooks/viewer/useViewerBookmarks';
import type { usePageAnnotations } from '../../hooks/viewer/usePageAnnotations';
import type { usePageInfoFlow, ListTab } from '../../hooks/viewer/usePageInfoFlow';
import type { resolveVariantMembers } from '../../utils/variantDisplay';

interface ViewerBodyModalsProps {
  content: ContentDetail;
  settings: ViewerSurfaceSettings;
  orch: ReturnType<typeof useViewerOrchestrator>;
  modals: ReturnType<typeof useViewerModals>;
  flow: ReturnType<typeof usePageInfoFlow>;
  bk: ReturnType<typeof useViewerBookmarks>;
  pa: ReturnType<typeof usePageAnnotations>;
  currentPages: number[];
  variantMembers: ReturnType<typeof resolveVariantMembers>;
  selectVariant: (id: number) => void;
}

/** ViewerBody のモーダル / オーバーレイ群（ContentsReadPage から as-is 移動） */
export function ViewerBodyModals({
  content,
  settings,
  orch,
  modals,
  flow,
  bk,
  pa,
  currentPages,
  variantMembers,
  selectVariant
}: ViewerBodyModalsProps) {
  const navigate = useNavigate();
  // cbz 同梱 ComicInfo と DB のページ属性を合成した目次（章題を持つ作品でだけタブを出す）
  const toc = orch.toc;
  const contentDirection = useContentReadingDirection(content);
  // 差分タブから別バリアントの該当ページへ飛ぶ専用の切替（モーダルを閉じてから遷移）。
  // 帯（ViewerDiffStrip）用とは別に、ギャラリー内の遷移として独立させる
  const selectVariantFromList = useVariantSwitchNavigation(() => flow.setListOpen(false));
  // グループのページが別バリアントにまたがらなければ byId を空のままにする = 常に undefined
  // （家族のメンバー数で判定すると、ページを持たない音声バリアントがいるだけで全サムネに「main」が付く）
  const labelsEnabled = spansMultipleContents(orch.diffGroups.groups);
  const variantLabelById = useMemo(() => {
    if (!labelsEnabled) return new Map<number, string>();
    return new Map(variantMembers.map((m) => [m.id, m.displayLabel]));
  }, [labelsEnabled, variantMembers]);
  const variantLabelFor = useCallback((id: number) => variantLabelById.get(id), [variantLabelById]);
  return (
    <>
      <ViewerDirectionSuggestionBar directionOnOpen={orch.directionOnOpen} />
      <ViewerListModal
        open={flow.listOpen}
        onOpenChange={flow.setListOpen}
        tabs={[
          // 章情報を持つ cbz でだけ出す（ComicInfo の Bookmark 由来）
          ...(toc.length > 0
            ? [
                {
                  key: 'toc',
                  label: '目次',
                  count: toc.length,
                  content: (
                    <ViewerTocListBody
                      toc={toc}
                      currentPage={orch.state.pageNumber}
                      onGoto={orch.handleGoto}
                      onClose={() => flow.setListOpen(false)}
                    />
                  )
                }
              ]
            : []),
          {
            key: 'pages',
            label: 'ページ',
            count: content.totalPages,
            content: (
              <ViewerThumbnailGrid
                contentId={content.id}
                totalPages={content.totalPages}
                currentPages={currentPages}
                onGoto={orch.handleGoto}
                onClose={() => flow.setListOpen(false)}
                bookmarks={bk.bookmarks}
              />
            )
          },
          {
            // 件数は人が付けた DB 行の数（cbz 由来を足すと操作の手掛かりにならない）
            key: 'attributes',
            label: '属性',
            count: orch.pageAttrs.list.length,
            content: (
              <ViewerAttributeListBody
                contentId={content.id}
                totalPages={content.totalPages}
                currentPage={orch.state.pageNumber}
                comicInfo={orch.comicInfo}
                pageAttrs={orch.pageAttrs}
              />
            )
          },
          {
            // 画像ビューアーでは常に出す（未計算・0 組はタブの中の空状態で受ける）
            key: 'diffs',
            label: '差分',
            count: orch.diffGroups.groups.length > 0 ? orch.diffGroups.groups.length : undefined,
            content: (
              <ViewerDiffListBody
                contentId={content.id}
                totalPages={content.totalPages}
                currentPage={orch.state.pageNumber}
                diffGroups={orch.diffGroups}
                variantLabelFor={variantLabelFor}
                onGoto={(page) => {
                  orch.handleGoto(page);
                  flow.setListOpen(false);
                }}
                onGotoVariant={(id, page) => selectVariantFromList(id, { page })}
              />
            )
          },
          {
            key: 'bookmarks',
            label: 'ブックマーク',
            count: bk.bookmarks.length,
            content: (
              <ViewerBookmarkListBody
                contentId={content.id}
                bookmarks={bk.bookmarks}
                annotations={pa.annotations}
                currentPages={currentPages}
                direction={orch.state.direction}
                onGoto={orch.handleGoto}
                onEdit={(bm) => flow.openPage(bm.positionStart)}
                onDelete={bk.handleDelete}
                onAdd={bk.handleAdd}
                onClose={() => flow.setListOpen(false)}
              />
            )
          }
        ]}
        activeTab={flow.listTab}
        onTabChange={(key) => flow.setListTab(key as ListTab)}
      />
      <ViewerPageInfoModal
        open={flow.open && flow.target === 'bookmark'}
        onOpenChange={flow.setOpen}
        page={flow.selectedPage}
        contentId={content.id}
        pageQuality={orch.pageQualityResolved}
        pageNames={orch.pageNames}
        annotation={pa.annotations.get(flow.selectedPage)}
        bookmark={bk.bookmarks.find((b) => b.positionStart === flow.selectedPage)}
        onSaveAnnotation={pa.save}
        onAddBookmark={bk.handleAdd}
        onUpdateBookmark={bk.handleUpdate}
        onDeleteBookmark={bk.handleDelete}
      />
      <ViewerPageAttributeModal
        open={flow.open && flow.target === 'attribute'}
        onOpenChange={flow.setOpen}
        page={flow.selectedPage}
        contentId={content.id}
        naturalSizes={orch.naturalSizes}
        pageNames={orch.pageNames}
        pageAttribute={{
          value: orch.pageAttrs.byPage.get(flow.selectedPage),
          comicInfo: orch.comicInfo,
          onSave: orch.pageAttrs.save
        }}
        onOpenBulk={() => flow.openList('attributes')}
      />
      <ViewerSettingsDialog
        open={modals.settingsOpen}
        onOpenChange={modals.setSettingsOpen}
        settings={{
          ...settings,
          direction: orch.state.direction,
          layout: orch.state.layout,
          pageMode: orch.state.pageMode
        }}
        onUpdateSettings={orch.handleUpdateSettings}
        pageQualityMode={orch.pageQualityMode}
        onChangePageQualityMode={orch.setPageQualityMode}
        pageQualityLocked={orch.pageQualityLocked}
        interpolation={{
          mode: orch.interpolation.mode,
          ruleTagLabel: orch.interpolation.ruleTagLabel,
          onChange: orch.interpolation.setMode
        }}
        fitUpscale={{
          enabled: orch.fitUpscale.enabled,
          onChange: orch.fitUpscale.setEnabled
        }}
        contentDirection={{
          value: contentDirection.value,
          onChange: contentDirection.save
        }}
      />
      <ViewerVariantModal
        open={modals.variantOpen}
        onOpenChange={modals.setVariantOpen}
        members={variantMembers}
        onSelect={selectVariant}
      />
      <ViewerCompletionOverlay
        open={orch.nextUpOpen}
        content={content}
        onClose={() => orch.setNextUpOpen(false)}
        onReturnToList={orch.handleClose}
        onNavigate={navigate}
      />
    </>
  );
}
