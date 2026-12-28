import { useMemo } from 'react';
import { UnifiedModal } from './UnifiedModal';
import { FileListModalContent, FILE_LIST_MODAL_CLASS } from './FileListModal/FileListModalContent';
import type { CurrentThumbnail, PickerSource, ThumbnailChoice } from './FileListModal/pickerTypes';

export type { ServerArchive, ThumbnailChoice, PickerSource } from './FileListModal/pickerTypes';

interface FileListModalProps {
  isOpen: boolean;
  onClose: () => void;
  source: PickerSource;
  current?: CurrentThumbnail;
  initialSelectedFile?: File;
  onPick?: (choice: ThumbnailChoice) => void;
  /** 追加ページだけが渡す。渡さなければ削除ボタンを出さない */
  onRemoveLocalFile?: (fileIndex: number) => void;
}

/**
 * 呼び出し側が毎回 source を作り直しても行を組み直さないよう、中身の参照で安定させる
 * （行の再計算・一覧の再描画は source の参照に連動する）
 */
function useStableSource(source: PickerSource): PickerSource {
  const {
    slotId,
    localFiles,
    zipContents,
    previewUrls,
    serverArchives,
    serverVideos,
    markLocalAsNew
  } = source;
  return useMemo(
    () => ({
      slotId,
      localFiles,
      zipContents,
      previewUrls,
      serverArchives,
      serverVideos,
      markLocalAsNew
    }),
    [slotId, localFiles, zipContents, previewUrls, serverArchives, serverVideos, markLocalAsNew]
  );
}

function useStableCurrent(current: CurrentThumbnail | undefined): CurrentThumbnail {
  const file = current?.file;
  const entryName = current?.entryName;
  const fileIndex = current?.frame?.fileIndex;
  const ms = current?.frame?.ms;
  return useMemo(
    () => ({
      file,
      entryName,
      frame: fileIndex != null && ms != null ? { fileIndex, ms } : undefined
    }),
    [file, entryName, fileIndex, ms]
  );
}

/** 追加 / 編集ページのファイル一覧（サムネイルの選択）。中身は FileListModal/FileListModalContent */
export function FileListModal({ source, current, ...props }: FileListModalProps) {
  const stableSource = useStableSource(source);
  const stableCurrent = useStableCurrent(current);
  return (
    <UnifiedModal
      open={props.isOpen}
      onOpenChange={(open) => {
        if (!open) props.onClose();
      }}
      onOpenAutoFocus={(e) => e.preventDefault()}
      className={FILE_LIST_MODAL_CLASS}
    >
      <FileListModalContent source={stableSource} current={stableCurrent} {...props} />
    </UnifiedModal>
  );
}
