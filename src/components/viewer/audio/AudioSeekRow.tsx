import { useMemo } from 'react';
import { cn } from '@/lib/utils';
import { ViewerSeekBar } from '../ViewerSeekBar';
import { BookmarkSeekMarkers } from '../BookmarkSeekMarkers';
import { ViewerLoopSeekOverlay } from '../ViewerLoopSeekOverlay';
import { formatMs } from '../../../utils/progressLabel';
import { useSeekScrub } from '../../../hooks/viewer/useSeekScrub';
import type { ContentDetailBookmark } from '../../../types/ui';
import type { LoopRange } from '../../../utils/loopRange';

interface Props {
  /** 秒（VideoController.currentTime） */
  currentTime: number;
  /** 秒。fallbackDurationMs 込みの解決済みの値を呼び出し側（AudioTransportBar）から渡す */
  duration: number;
  seek: (sec: number) => void;
  /** 全 fileIndex のしおり。表示は currentFileIndex で絞り込む（このコンポーネントの責務） */
  bookmarks: ContentDetailBookmark[];
  currentFileIndex: number;
  /** A-B 区間リピートの状態。off なら何も重ねず、行の高さも変えない */
  loopRange: LoopRange;
}

/**
 * 音楽ビューアーのシーク行（時刻 + シークバー + 長さ）。共通 ViewerSeekBar + BookmarkSeekMarkers
 * + ViewerLoopSeekOverlay を使う（動画の VideoSeekRow と同じ構成）。AudioTransportBar から切り出した。
 */
export function AudioSeekRow({
  currentTime,
  duration,
  seek,
  bookmarks,
  currentFileIndex,
  loopRange
}: Props) {
  const scrub = useSeekScrub(seek);
  const positionSec = scrub.scrubSec ?? currentTime;
  // いま鳴っているトラックのものだけ出す。別トラックのしおりは今のシークバー上では位置が意味を持たない。
  // 曲単体（kind === 'file'）は位置を持たないので出さない
  const trackBookmarks = useMemo(
    () => bookmarks.filter((bm) => bm.fileIndex === currentFileIndex && bm.kind !== 'file'),
    [bookmarks, currentFileIndex]
  );

  return (
    <div
      className={cn(
        'mx-auto flex w-full max-w-3xl items-center gap-3',
        // A/B ラベル（シークバーの上に float する）ぶんだけ空ける。off では普段どおり詰める
        loopRange.phase !== 'off' && 'pt-6'
      )}
    >
      <span className='w-12 text-right text-xs tabular-nums text-muted-foreground'>
        {formatMs(Math.round(positionSec * 1000))}
      </span>
      {/* ViewerSeekBar の className は内側の Slider に付くため、ここを伸ばすラッパが要る。
          これが無いとルートの relative が幅 0 に潰れ、重ねたマーカー/ループ帯（inset-x-0）も
          幅 0 になって全部が左端へ重なる（jsdom はレイアウトを計算しないのでテストでは出ない） */}
      <div className='min-w-0 flex-1'>
        <ViewerSeekBar
          ariaLabel='シーク'
          min={0}
          max={Math.max(duration, 1)}
          step={1}
          value={Math.min(positionSec, duration)}
          onPointerDown={scrub.onPointerDown}
          onPointerUp={scrub.onPointerUp}
          onValueChange={(v) => scrub.onValueChange([v])}
          onValueCommit={(v) => scrub.onValueCommit([v])}
        >
          <BookmarkSeekMarkers bookmarks={trackBookmarks} duration={duration} />
          <ViewerLoopSeekOverlay range={loopRange} duration={duration} tone='surface' />
        </ViewerSeekBar>
      </div>
      <span className='w-12 text-xs tabular-nums text-muted-foreground'>
        {formatMs(Math.round(duration * 1000))}
      </span>
    </div>
  );
}
