import { VideoFileRow } from '../video/VideoFileRow';
import { useVideoThumbnailOffset } from '../../../hooks/viewer/useVideoThumbnailOffset';
import type { ContentDetailFile } from '../../../types/ui';

interface Props {
  contentId: number;
  files: ContentDetailFile[];
  currentFileIndex: number;
  onSelect: (index: number) => void;
  onClose: () => void;
}

/** 動画ファイル一覧ボディ。ViewerListModal のファイルタブ内容として使用。 */
export function VideoFileListBody({
  contentId,
  files,
  currentFileIndex,
  onSelect,
  onClose
}: Props) {
  const { offsetMs } = useVideoThumbnailOffset();

  const select = (index: number) => {
    if (index === currentFileIndex) {
      onClose();
      return;
    }
    // クローズと履歴調整は onSelect 先（useVideoFileSwitchNavigation）に委譲
    onSelect(index);
  };

  return (
    <ul>
      {files.map((file, index) => (
        <VideoFileRow
          key={file.fileIndex}
          contentId={contentId}
          offsetMs={offsetMs}
          file={file}
          index={index}
          isCurrent={index === currentFileIndex}
          onSelect={select}
        />
      ))}
    </ul>
  );
}
