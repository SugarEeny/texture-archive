import { FilePlay } from 'lucide-react';
import { clampThumbnailFrameMs } from '../../../utils/clampThumbnailFrameMs';
import { formatTime } from '../../../utils/formatTime';
import { videoFileLabel } from '../../../utils/videoFileLabel';
import { ViewerThumbImage } from '../ViewerThumbImage';
import { api } from '../../../services/api';
import type { ContentDetailFile } from '../../../types/ui';

interface Props {
  contentId: number;
  offsetMs: number;
  file: ContentDetailFile;
  index: number;
  isCurrent: boolean;
  onSelect: (index: number) => void;
}

/** ファイル一覧の1行（サムネ・番号/再生中アイコン・ファイル名・長さ、クリックで切替）。 */
export function VideoFileRow({ contentId, offsetMs, file, index, isCurrent, onSelect }: Props) {
  return (
    <li
      onClick={() => onSelect(index)}
      className={`flex items-center gap-3 border-b border-border px-4 py-2.5 cursor-pointer ${
        isCurrent ? 'bg-primary-soft text-primary' : 'hover:bg-accent'
      }`}
    >
      <span className='flex w-6 shrink-0 justify-center text-sm tabular-nums text-muted-foreground'>
        {isCurrent ? <FilePlay className='size-4 text-primary' /> : index + 1}
      </span>
      <ViewerThumbImage
        src={api.getVideoFrameUrl(
          contentId,
          file.fileIndex,
          clampThumbnailFrameMs(offsetMs, file.length)
        )}
        alt={videoFileLabel(file, index)}
        loading='lazy'
        className='aspect-video w-20 shrink-0 rounded-sm bg-muted'
        imgClassName='h-full w-full rounded-sm object-contain'
        spinnerClassName='text-muted-foreground'
      />
      <span className='min-w-0 flex-1 truncate text-sm'>{videoFileLabel(file, index)}</span>
      {file.length != null && (
        <span className='shrink-0 text-xs tabular-nums text-muted-foreground'>
          {formatTime(file.length / 1000)}
        </span>
      )}
    </li>
  );
}
