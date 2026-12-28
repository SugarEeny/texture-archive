import { useCallback, useMemo, useRef } from 'react';
import { cn } from '../../lib/utils';
import { isVideoFile } from '../../utils/fileUtils';
import { pagePreviewUrl } from '../edit-content/ExistingEditSlotContent/variantPageThumbnail';
import { buildPickerRows, isArchiveRow, localArchiveContentKey } from './buildPickerRows';
import { FileListFooter } from './FileListFooter';
import { FileListHeader } from './FileListHeader';
import { FileListPane, type FileListPaneActions } from './FileListPane';
import { PreviewPane } from './PreviewPane';
import { useFilePicker } from './useFilePicker';
import type { CurrentThumbnail, PickerSource, ThumbnailChoice } from './pickerTypes';

/**
 * UnifiedModal の className に渡す（PC は 896x580 固定、SP は全画面）。中身は h-full で埋める。
 * SP は UnifiedModal の外枠の余白（1rem + safe-area）から fixed で抜け出し、ノッチ分は内側の padding で避ける
 */
export const FILE_LIST_MODAL_CLASS = [
  'flex w-full flex-col overflow-hidden p-0',
  'sm:h-[580px] sm:max-h-full sm:max-w-4xl',
  'max-sm:fixed max-sm:inset-x-0 max-sm:top-0 max-sm:h-[var(--app-height)] max-sm:max-w-none',
  'max-sm:rounded-none max-sm:border-0',
  'max-sm:pt-[env(safe-area-inset-top)] max-sm:pb-[env(safe-area-inset-bottom)]'
].join(' ');

interface Props {
  isOpen: boolean;
  onClose: () => void;
  source: PickerSource;
  current?: CurrentThumbnail;
  initialSelectedFile?: File;
  onPick?: (choice: ThumbnailChoice) => void;
  onRemoveLocalFile?: (fileIndex: number) => void;
}

/**
 * ファイル一覧モーダルの中身（UnifiedModal の子として置く。DialogTitle を含む）。
 * ヘッダー・左の一覧・右のプレビュー・フッター。SP（max-sm:）は一覧面とプレビュー面を state.pane で切り替える。
 * source は useMemo などで参照を安定させること。
 */
export function FileListModalContent(props: Props) {
  const { source, current, onRemoveLocalFile } = props;
  const picker = useFilePicker(props);
  const { state, rows, selectedRow, subject, entryPreview } = picker;
  const detachCoverRef = useRef<(() => string | null) | null>(null);

  const container = useMemo(() => {
    if (state.containerKey == null) return null;
    const hit = buildPickerRows(source, null, '').find((r) => r.key === state.containerKey);
    return hit && isArchiveRow(hit) ? hit : null;
  }, [source, state.containerKey]);

  const actions = useMemo<FileListPaneActions>(
    () => ({
      onSelect: picker.openPreview,
      onEnter: picker.enterArchive,
      onExit: picker.exitArchive,
      onQuery: picker.setQuery,
      onDoubleClick: picker.pickRow,
      onRemove: picker.removeRow,
      onKeyDown: picker.handleKeyDown
    }),
    [picker]
  );

  const { pick } = picker;
  const handlePick = useCallback(
    () => void pick({ detachCover: () => detachCoverRef.current?.() ?? null }),
    [pick]
  );

  const imageUrl =
    subject?.kind === 'file'
      ? source.previewUrls?.get(localArchiveContentKey(source.slotId, subject.file))
      : subject?.kind === 'entry'
        ? (entryPreview.previewUrl ?? undefined)
        : subject?.kind === 'serverPage'
          ? pagePreviewUrl(subject.contentId, subject.page)
          : undefined;
  const isVideo =
    subject?.kind === 'serverVideo' || (subject?.kind === 'file' && isVideoFile(subject.file.name));
  const inList = state.pane === 'list';

  return (
    <div className='flex h-full min-h-0 flex-col'>
      <FileListHeader
        count={rows.length}
        pane={state.pane}
        previewName={selectedRow?.name}
        onBack={picker.showList}
        onClose={props.onClose}
      />
      <div className='flex min-h-0 grow'>
        <div
          className={cn(
            'min-h-0 w-80 shrink-0 border-r border-border max-sm:w-full max-sm:border-r-0',
            !inList && 'max-sm:hidden'
          )}
        >
          <FileListPane
            rows={rows}
            container={container}
            query={state.query}
            selectedKey={state.selectedKey}
            current={current}
            slotId={source.slotId}
            previewUrls={source.previewUrls}
            markLocalAsNew={source.markLocalAsNew}
            removable={!!onRemoveLocalFile}
            actions={actions}
          />
        </div>
        <div className={cn('flex min-w-0 grow flex-col p-4', inList && 'max-sm:hidden')}>
          <PreviewPane
            subject={subject}
            subjectKey={state.selectedKey}
            imageUrl={imageUrl}
            isExtracting={subject?.kind === 'entry' && entryPreview.status === 'loading'}
            videoRef={picker.videoRef}
            videoFpsRef={picker.videoFpsRef}
            detachCoverRef={detachCoverRef}
          />
        </div>
      </div>
      <div className={cn(inList && 'max-sm:hidden')}>
        <FileListFooter
          name={selectedRow?.name ?? null}
          size={selectedRow?.size ?? null}
          isVideo={isVideo}
          videoRef={picker.videoRef}
          subjectKey={state.selectedKey}
          pickability={picker.pickability}
          isCurrentSelected={picker.isCurrentSelected}
          onPick={handlePick}
        />
      </div>
    </div>
  );
}
