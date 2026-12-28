import { useRef, useState } from 'react';
import { TriangleAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { RenderedFormatBox } from '@/components/common/RenderedFormatBox';
import { SquareThumb } from '@/components/common/SquareThumb';
import { COLLECTED_FILE_KIND_ICONS } from '../../../utils/collected/collectedFileKindIcons';
import { api } from '@/services/api';
import {
  COLLECTED_FILE_KIND_LABELS,
  collectedFileSetSummaryLabel
} from '../../../utils/collected/collectedFileSetView';
import type { CollectedSlotFiles } from '../../../utils/collected/collectedTypes';

interface Props {
  collectedFiles: CollectedSlotFiles;
  /** 押すと親へ通知するだけ。作品ファイルを外す実処理（updateSlot）は呼び出し側（次段配線）の責務 */
  onRemove: () => void;
  /**
   * 置き換え確認後に呼ぶ。実際のスロット差し替え（`useFileSlots.handleFileDrop` 相当）は
   * 呼び出し側（次段配線）の責務。このコンポーネント自身は確認前に確定しない
   */
  onReplace: (files: FileList | File[]) => void;
}

/**
 * まとめカード（承認済みデザイン D-1）。採録の作品ファイル（束）がスロットに乗っているとき、
 * 手元ファイル一覧の代わりにこれ1枚を表示する。
 *
 * **幅の切り替えはこのコンポーネント自身が `@container` で持つ**（20rem = Tailwind の既定
 * `@xs`）。以上では出所行の末尾に「外す」を置き、未満では全幅で下に積んで外部 ID 行を畳む
 * （D-SP 準拠）。
 *
 * **ドロップ検出はこの部品が自分で持つ**（`FileSlotTabContent` の container-level
 * `useContainerDropZone` とは独立）。手元ファイルの確認なし上書きを避けるため、ドロップ直後に
 * `onReplace` を呼ばず、置き換え確認 UI へ差し替えて確定操作を待つ。次段配線では、
 * `hasFiles`（`slot.files.length > 0`）だけを見る container-level ドロップに collectedFiles
 * 付きスロットの drop がすり抜けない（=確認なしで直接 `handleFileDrop` を呼んでしまわない）よう、
 * この部品を使う分岐では container 側のドロップを無効化する必要がある
 */
export function CollectedFilesSlotBody({ collectedFiles, onRemove, onReplace }: Props) {
  const [pendingFiles, setPendingFiles] = useState<FileList | File[] | null>(null);
  const dragDepthRef = useRef(0);

  const handleDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    dragDepthRef.current++;
  };
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };
  const handleDragLeave = () => {
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
  };
  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    dragDepthRef.current = 0;
    if (e.dataTransfer.files.length > 0) setPendingFiles(e.dataTransfer.files);
  };

  if (pendingFiles) {
    return (
      <ReplaceConfirm
        collectedFiles={collectedFiles}
        onCancel={() => setPendingFiles(null)}
        onConfirm={() => {
          onReplace(pendingFiles);
          setPendingFiles(null);
        }}
      />
    );
  }

  const { label, unit } = COLLECTED_FILE_KIND_LABELS[collectedFiles.kind];
  const KindIcon = COLLECTED_FILE_KIND_ICONS[collectedFiles.kind];
  // 無い（古い永続値・images 以外）は 0 枚目
  const previewIndex = collectedFiles.previewIndex === undefined ? 0 : collectedFiles.previewIndex;

  return (
    <div
      data-testid='collected-files-slot-body'
      className='@container'
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <div className='flex flex-col gap-2.5 p-3.5 @xs:flex-row @xs:items-center @xs:gap-3.5'>
        <div className='flex min-w-0 flex-1 items-center gap-3'>
          {collectedFiles.kind === 'images' && previewIndex !== null ? (
            <SquareThumb
              src={api.buildCollectedFileUrl(collectedFiles.collectedId, previewIndex)}
              alt={`${label}${collectedFiles.fileCount}${unit}`}
              iconSize={24}
              className='size-14 shrink-0 rounded-lg @xs:size-16'
            />
          ) : collectedFiles.kind === 'images' && collectedFiles.formatLabel ? (
            // 出せる画像が無い（psd / clip だけ）。取り込むと表示される
            <RenderedFormatBox
              label={collectedFiles.formatLabel}
              className='size-14 shrink-0 rounded-lg @xs:size-16'
            />
          ) : (
            // 画像以外は先頭に絵が無いので、種類のアイコンを枠に置く（5 種とも表から）
            <div
              data-testid='collected-kind-icon'
              data-kind={collectedFiles.kind}
              className='flex size-14 shrink-0 items-center justify-center rounded-lg border border-border bg-muted text-muted-foreground @xs:size-16'
            >
              <KindIcon size={24} aria-hidden='true' />
            </div>
          )}
          <div className='min-w-0 flex-1'>
            <p className='truncate text-sm font-semibold'>
              {collectedFiles.platformName} の作品ファイル
            </p>
            <p className='mt-0.5 hidden truncate text-xs tabular-nums text-muted-foreground @xs:block'>
              外部ID {collectedFiles.externalId}
            </p>
            <p className='mt-0.5 truncate text-xs tabular-nums text-muted-foreground'>
              {collectedFileSetSummaryLabel(collectedFiles)}
            </p>
          </div>
        </div>
        <Button
          type='button'
          variant='outline'
          size='sm'
          onClick={() => onRemove()}
          className='w-full @xs:w-auto @xs:shrink-0'
        >
          外す
        </Button>
      </div>
    </div>
  );
}

/**
 * 手元ファイルドロップ後の置き換え確認（承認済みデザイン D-1）。
 * 警告は面ではなく枠に置く（design_system §1.4 / frontend-conventions.md）
 */
function ReplaceConfirm({
  collectedFiles,
  onCancel,
  onConfirm
}: {
  collectedFiles: CollectedSlotFiles;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const { label, unit } = COLLECTED_FILE_KIND_LABELS[collectedFiles.kind];
  return (
    <div
      data-testid='collected-files-replace-confirm'
      className='flex flex-col gap-2.5 rounded-xl border border-warning p-3.5'
    >
      <div className='flex items-start gap-2'>
        <TriangleAlert className='mt-0.5 size-4 shrink-0 text-warning' aria-hidden='true' />
        <p className='text-sm'>
          手元のファイルに置き換えますか？ 作品ファイル（{label}
          {collectedFiles.fileCount}
          {unit}）は使われなくなります
        </p>
      </div>
      <div className='flex justify-end gap-2'>
        <Button type='button' variant='outline' size='sm' onClick={onCancel}>
          キャンセル
        </Button>
        <Button type='button' variant='destructive' size='sm' onClick={onConfirm}>
          置き換える
        </Button>
      </div>
    </div>
  );
}
