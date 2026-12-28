import type { useFileSlots } from '../../hooks/useFileSlots';
import { FileListModal, type ThumbnailChoice } from '../FileListModal';
import type { AddFileListModalState } from './useAddFileListModal';

interface Props {
  state: AddFileListModalState | null;
  files: Pick<
    ReturnType<typeof useFileSlots>,
    'fileSlots' | 'zipContents' | 'previewUrls' | 'updateSlot' | 'removeFile'
  >;
  onClose: () => void;
}

/** 追加ページで選べるのは手元のファイル（とその中のエントリ）だけ */
function applyLocalChoice(files: Props['files'], slotId: string, choice: ThumbnailChoice) {
  if (choice.kind !== 'file') return;
  files.updateSlot(slotId, {
    thumbnailFile: choice.file,
    thumbnailPreview: choice.previewUrl,
    thumbnailEntryName: choice.entryName,
    isThumbnailManual: false
  });
}

/** ファイル一覧モーダルの単一ホスト。Shell の Dialogs に 1 つだけ置く */
export function AddFileListModalHost({ state, files, onClose }: Props) {
  const slot = state ? files.fileSlots.find((s) => s.id === state.slotId) : null;
  if (!state || !slot) return null;
  return (
    <FileListModal
      isOpen={true}
      onClose={onClose}
      source={{
        slotId: slot.id,
        localFiles: slot.files,
        zipContents: files.zipContents,
        previewUrls: files.previewUrls
      }}
      current={{ file: slot.thumbnailFile, entryName: slot.thumbnailEntryName }}
      initialSelectedFile={state.initialFile}
      onPick={(choice) => applyLocalChoice(files, slot.id, choice)}
      onRemoveLocalFile={(i) => files.removeFile(slot.id, i)}
    />
  );
}
