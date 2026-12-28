import { useMemo } from 'react';
import type { useDocumentViewerOrchestrator } from '../../../hooks/viewer/document/useDocumentViewerOrchestrator';
import { bookmarkListMetaAt } from '../../../utils/document/bookmarkListMeta';
import { ViewerVariantModal } from '../ViewerVariantModal';
import { DocumentAnnotationModal, type DocumentAnnotationTarget } from './DocumentAnnotationModal';
import { DocumentSearchPanel } from './DocumentSearchPanel';
import { DocumentSettingsDialog } from './DocumentSettingsDialog';
import { DocumentTocModal, type DocumentBookmarkItem } from './DocumentTocModal';

type Orchestrator = ReturnType<typeof useDocumentViewerOrchestrator>;

interface Props {
  vm: Orchestrator;
  /** 注釈モーダルの対象（本文抜粋込み）。null なら未選択 */
  annotationTarget: DocumentAnnotationTarget | null;
  onOpenAnnotation: (offset: number, bookmarkId: number | null, comment: string) => void;
  onCloseAnnotation: () => void;
}

/** 文章ビューアーのモーダル群（検索 / 設定 / ギャラリー / 注釈編集 / バリアント）。ViewerBodyModals と同じ分離パターン。 */
export function DocumentViewerModals({
  vm,
  annotationTarget,
  onOpenAnnotation,
  onCloseAnnotation
}: Props) {
  const { model, modals, settings } = vm;

  const bookmarkItems: DocumentBookmarkItem[] = useMemo(
    () =>
      model
        ? vm.bookmarks.bookmarks.map((b) => {
            const meta = bookmarkListMetaAt(model, b.positionStart);
            return {
              id: b.id,
              positionStart: b.positionStart,
              positionEnd: b.positionEnd,
              comment: b.comment,
              snippet: meta.excerpt,
              chapterTitle: meta.chapterTitle
            };
          })
        : [],
    [model, vm.bookmarks.bookmarks]
  );

  const handleSaveAnnotation = async (data: {
    offset: number;
    bookmarkId: number | null;
    comment: string;
    score: number | null;
    tags: { id?: number | null; name?: string }[];
  }) => {
    if (data.bookmarkId == null) {
      await vm.bookmarks.handleAdd(data.offset, data.comment || undefined, undefined, vm.fileIndex);
    } else {
      await vm.bookmarks.handleUpdate(data.bookmarkId, data.comment || null);
    }
    await vm.annotations.save(vm.fileIndex, data.offset, { score: data.score, tags: data.tags });
  };

  return (
    <>
      <DocumentSearchPanel
        open={modals.searchOpen}
        onClose={() => modals.setSearchOpen(false)}
        query={vm.search.query}
        onQueryChange={vm.search.setQuery}
        hits={vm.search.hits}
        activeIndex={vm.search.activeIndex}
        onRun={vm.search.run}
        onSelect={vm.selectSearchHit}
      />

      <DocumentSettingsDialog
        open={modals.settingsOpen}
        onOpenChange={modals.setSettingsOpen}
        settings={settings}
        onChange={(patch) => vm.updateSettings(patch)}
        canSpread={vm.spreadCapable}
        pageAnimation={vm.pageAnimation}
        onPageAnimationChange={vm.setPageAnimation}
      />

      <DocumentTocModal
        open={modals.tocOpen}
        onOpenChange={modals.setTocOpen}
        toc={model?.toc ?? []}
        bookmarks={bookmarkItems}
        currentOffset={vm.nav.anchorOffset}
        onJumpOffset={vm.nav.gotoOffset}
        onEditBookmark={(bm) => onOpenAnnotation(bm.positionStart, bm.id, bm.comment ?? '')}
      />

      <DocumentAnnotationModal
        open={modals.annotationOffset !== null}
        onOpenChange={(open) => {
          if (!open) onCloseAnnotation();
        }}
        target={annotationTarget}
        annotation={
          vm.annotations.annotations.get(`${vm.fileIndex}:${annotationTarget?.offset}`) ?? null
        }
        onSave={handleSaveAnnotation}
        onDelete={vm.bookmarks.handleDelete}
        listChapterTitle={
          model && annotationTarget
            ? bookmarkListMetaAt(model, annotationTarget.offset).chapterTitle
            : null
        }
      />

      <ViewerVariantModal
        open={modals.variantOpen}
        onOpenChange={modals.setVariantOpen}
        members={vm.variantMembers}
        onSelect={vm.selectVariant}
      />
    </>
  );
}
