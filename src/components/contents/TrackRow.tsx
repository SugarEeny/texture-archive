import React, { useRef } from 'react';
import { Check } from 'lucide-react';
import { cn } from '../../lib/utils';
import { Item, ItemMedia, ItemContent, ItemTitle, ItemActions } from '../ui/item';
import { formatMs } from '../../utils/progressLabel';
import { fileProgressPct, rowSeekMs, rowResumeMs, TrackFile } from '../../utils/trackList';
import { useRowScrub } from '../../hooks/useRowScrub';
import { audioTrackTitle } from '../../utils/audioTrackLabel';
import { fileDisplayName } from '../../utils/fileDisplayName';

interface TrackRowProps {
  file: TrackFile;
  /** 音声作品か（true: トラック名をメタデータ由来にし、無ければ拡張子を落とす） */
  isAudio?: boolean;
  displayIndex: number;
  isActive: boolean;
  /** seek=true は長押しスクラブ確定（明示シーク）、false は単純クリック（キャッシュ位置での再開） */
  onSeekFile: (fileIndex: number, ms: number, seek: boolean) => void;
  onSelectIntent?: (e?: React.MouseEvent) => boolean;
  /** 右クリック時に fileIndex を通知（カードのコンテキストメニューにトラック単体項目を出すため） */
  onTrackContextMenu?: (fileIndex: number) => void;
}

export function TrackRow({
  file,
  isAudio = false,
  displayIndex,
  isActive,
  onSeekFile,
  onSelectIntent,
  onTrackContextMenu
}: TrackRowProps) {
  const rowRef = useRef<HTMLDivElement>(null);
  const scrub = useRowScrub(rowRef, (f) => {
    if (onSelectIntent?.()) return;
    onSeekFile(file.fileIndex, rowSeekMs(file.length ?? 0, f), true);
  });

  const displayPct =
    scrub.scrubFraction != null ? scrub.scrubFraction * 100 : fileProgressPct(file);
  const durationLabel =
    scrub.scrubFraction != null
      ? formatMs(rowSeekMs(file.length ?? 0, scrub.scrubFraction))
      : file.length != null
        ? formatMs(file.length)
        : '';

  return (
    <Item
      ref={rowRef}
      data-testid='track-row'
      variant='outline'
      className={cn(
        'relative flex-nowrap overflow-hidden cursor-pointer select-none hover:bg-accent touch-pan-y',
        isActive && 'bg-primary-soft text-primary',
        scrub.scrubbing && 'ring-1 ring-primary'
      )}
      onContextMenu={() => onTrackContextMenu?.(file.fileIndex)}
      onClick={(e) => {
        if (onSelectIntent?.(e)) return;
        e.stopPropagation();
        if (scrub.consumeSuppressedClick()) return;
        onSeekFile(file.fileIndex, rowResumeMs(file), false);
      }}
    >
      {/* 再生進捗の背景塗りレイヤ — primary トークンで半透明・overflow-hidden でクリップ
          スクラブ中は transition-[width] を外し、幅の変化を指の動きに即時追従させる
          （スクラブ外＝離した後の復帰時のみ滑らかにアニメーションする） */}
      <div
        data-testid='track-progress-fill'
        className={cn(
          'absolute inset-y-0 left-0 bg-primary/15 pointer-events-none',
          !scrub.scrubbing && 'transition-[width]'
        )}
        style={{ width: `${displayPct}%` }}
      />
      <ItemMedia
        data-testid={`track-number-${file.fileIndex}`}
        className='relative z-10 w-8 tabular-nums text-sm font-medium text-muted-foreground'
      >
        {displayIndex}
      </ItemMedia>
      <ItemContent className='relative z-10 min-w-0'>
        {/* ui/item の ItemTitle は flex w-fit のため truncate が効かない → block 化して省略表示 */}
        <ItemTitle className='block max-w-full truncate'>
          {isAudio ? audioTrackTitle(file) : (fileDisplayName(file) ?? '')}
        </ItemTitle>
      </ItemContent>
      <ItemActions className='relative z-10 shrink-0 self-center gap-1 text-muted-foreground tabular-nums'>
        {file.isFinished && <Check size={12} className='text-success' />}
        <span data-testid={`track-duration-${file.fileIndex}`}>{durationLabel}</span>
      </ItemActions>
    </Item>
  );
}
