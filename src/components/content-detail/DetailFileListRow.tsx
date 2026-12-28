import { ChevronRight, FolderArchive } from 'lucide-react';
import type { ContentDetailFile, ContentDetailProgress } from '../../types/ui';
import { buildContentDownloadUrl } from '../../services/api';
import { formatSize } from '../../utils/fileUtils';
import { FileDownloadButton } from './FileDownloadButton';
import { cn } from '../../lib/utils';
import { FILE_ROW_HEIGHT, fileRowLabel } from './fileRowMeta';

interface Props {
  contentId: number;
  file: ContentDetailFile;
  progress: ContentDetailProgress | undefined;
  isTimed: boolean;
  isAudio: boolean;
  /** アーカイブなら中身を見る導線を出す */
  onDrillDown?: () => void;
}

function formatLength(length: number | null): string {
  if (length == null) return '';
  const totalSec = Math.floor(length / 1000);
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${min}:${sec.toString().padStart(2, '0')}`;
}

function percentOf(file: ContentDetailFile, progress: ContentDetailProgress | undefined): number {
  if (!progress) return 0;
  if (progress.isFinished) return 100;
  const total = file.length || 0;
  if (total <= 0) return 0;
  return Math.min(100, Math.floor((progress.position / total) * 100));
}

/**
 * ファイル一覧の1行。**高さを 44px に固定する**（§7.7-2）。
 *
 * 進捗は「2行目の全幅バー」をやめ、行の下端に敷く細い帯にした。行の中に情報を積むと
 * 中身によって高さが変わり、仮想スクロールの測定が安定しない。
 *
 * **区切りの罫線は行が持つ。** カードの縁をやめた（§7.7.2）ので、
 * スクロールする範囲の手触りは行の罫線が担う。`border-box` なので 44px は変わらない。
 * アーカイブ行が中身を展開して数千 px になっていたのが最たるもので、そちらは
 * ドリルダウンへ出した（§7.7-3）。
 */
export function DetailFileListRow({
  contentId,
  file,
  progress,
  isTimed,
  isAudio,
  onDrillDown
}: Props) {
  const label = fileRowLabel(file, isAudio);
  const percent = percentOf(file, progress);
  const isFinished = progress?.isFinished ?? false;

  const body = (
    <>
      <span className='w-6 shrink-0 text-center text-[11px] font-bold text-muted-foreground tabular-nums'>
        {String(file.fileIndex + 1).padStart(2, '0')}
      </span>
      {onDrillDown && <FolderArchive className='size-4 shrink-0 text-muted-foreground' />}
      <span className='grow truncate text-sm font-medium' title={file.fileName ?? undefined}>
        {label}
      </span>
      {isTimed && file.length != null && (
        <span className='shrink-0 text-[11px] font-medium text-muted-foreground tabular-nums'>
          {formatLength(file.length)}
        </span>
      )}
      {!isTimed && file.fileSize != null && (
        <span className='shrink-0 text-[11px] font-medium text-muted-foreground tabular-nums'>
          {formatSize(file.fileSize)}
        </span>
      )}
    </>
  );

  return (
    <div
      data-testid={`file-row-${file.fileIndex}`}
      // 罫線は 44px の内側（border-box）。カードの縁をやめたぶん、行の区切りがここで要る
      className='relative flex items-center border-b border-border'
      style={{ height: FILE_ROW_HEIGHT }}
    >
      {onDrillDown ? (
        <button
          type='button'
          onClick={onDrillDown}
          aria-label={`${label} の中身を見る`}
          className='flex h-full grow items-center gap-3 rounded-lg px-3 text-left transition-colors hover:bg-accent'
        >
          {body}
          <ChevronRight className='size-4 shrink-0 text-muted-foreground' />
        </button>
      ) : (
        <div className='flex h-full grow items-center gap-3 px-3'>{body}</div>
      )}
      <div className='shrink-0 pr-1'>
        <FileDownloadButton
          url={buildContentDownloadUrl(contentId, `${contentId}:${file.fileIndex}`)}
          name={label}
        />
      </div>
      {/* 進捗は行の下端の帯。行の高さを変えずに済み、並んだときに進み具合を横に流し読みできる */}
      {percent > 0 && (
        <div
          data-testid='file-row-progress'
          className={cn(
            'pointer-events-none absolute inset-x-0 bottom-0 h-0.5 rounded-full',
            isFinished ? 'bg-foreground' : 'bg-primary'
          )}
          style={{ width: `${percent}%` }}
        />
      )}
    </div>
  );
}
