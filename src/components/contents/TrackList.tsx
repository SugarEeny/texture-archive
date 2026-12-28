import React from 'react';
import { cn } from '../../lib/utils';
import { ItemGroup } from '../ui/item';
import { TrackFile } from '../../utils/trackList';
import { TrackRow } from './TrackRow';

interface TrackListProps {
  files: TrackFile[];
  /** 音声作品か（true: トラック名をメタデータ由来にし、無ければ拡張子を落とす） */
  isAudio?: boolean;
  lastReadFileIndex?: number | null;
  onSeekFile: (fileIndex: number, ms: number, seek: boolean) => void;
  /** 開いているか。開閉は CardThumbnail がクリックで切り替える（PC / SP 共通） */
  open: boolean;
  onSelectIntent?: (e?: React.MouseEvent) => boolean;
  onTrackContextMenu?: (fileIndex: number) => void;
}

export function TrackList({
  files,
  isAudio = false,
  lastReadFileIndex,
  onSeekFile,
  open,
  onSelectIntent,
  onTrackContextMenu
}: TrackListProps) {
  return (
    <div
      data-testid='track-list'
      className={cn(
        // 作品サムネの上に重なる。下の絵を透かすのが目的なので、§6 の
        // 「半透明を使わない」の対象外（絵の上＝§1.5 側の判断になる）
        'absolute inset-0 z-10 overflow-y-auto bg-popover/80 text-popover-foreground backdrop-blur-sm',
        'opacity-0 pointer-events-none transition-opacity duration-200',
        open && 'opacity-100 pointer-events-auto'
      )}
      onClick={(e) => {
        if (onSelectIntent?.(e)) return;
        e.stopPropagation();
      }}
    >
      <ItemGroup className='gap-2 p-3'>
        {files.map((file, i) => (
          <TrackRow
            key={file.fileIndex}
            file={file}
            isAudio={isAudio}
            displayIndex={i + 1}
            isActive={file.fileIndex === lastReadFileIndex}
            onSeekFile={onSeekFile}
            onSelectIntent={onSelectIntent}
            onTrackContextMenu={onTrackContextMenu}
          />
        ))}
      </ItemGroup>
    </div>
  );
}
