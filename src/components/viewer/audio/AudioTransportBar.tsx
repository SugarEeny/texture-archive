import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  Repeat,
  Repeat1
} from 'lucide-react';
import { RotationAwareSlider as Slider } from '../../common/RotationAwareSlider';
import { Button } from '../../ui/button';
import { AudioSeekRow } from './AudioSeekRow';
import { ViewerLoopToggleButton } from '../ViewerLoopToggleButton';
import { ViewerLoopRow } from '../ViewerLoopRow';
import type { VideoController } from '../../../hooks/viewer/useVideoController';
import type { RepeatMode } from '../../../contexts/PersistentAudioContext';
import type { ContentDetailBookmark } from '../../../types/ui';
import type { UseLoopRangeResult } from '../../../hooks/viewer/useLoopRange';

const REPEAT_LABEL: Record<RepeatMode, string> = {
  none: 'リピート: なし',
  all: 'リピート: キュー',
  one: 'リピート: 1曲'
};

interface AudioTransportBarProps {
  c: VideoController;
  onPrev: () => void;
  onNext: () => void;
  hasPrev: boolean;
  hasNext: boolean;
  repeatMode: RepeatMode;
  onCycleRepeat: () => void;
  /** メタデータ未取得時に表示へ使う長さ（ContentFile.length） */
  fallbackDurationMs: number | null;
  trackError: string | null;
  /** シークバーに重ねるしおり（省略時は空配列扱い＝マーカー無し） */
  bookmarks?: ContentDetailBookmark[];
  /** いま鳴っているトラック（しおりの絞り込みに使う） */
  currentFileIndex?: number;
  /** A-B 区間リピート（useLoopRange の戻り値そのもの） */
  loop: UseLoopRangeResult;
  /** 渡されたときだけループ行に「しおりとして保存」ボタンを出す（第15段） */
  onSaveBookmark?: () => void;
  /** 渡されたときだけループ行に「詳細調整」ボタンを出す */
  onOpenDetail?: () => void;
}

export function AudioTransportBar({
  c,
  onPrev,
  onNext,
  hasPrev,
  hasNext,
  repeatMode,
  onCycleRepeat,
  fallbackDurationMs,
  trackError,
  bookmarks = [],
  currentFileIndex = 0,
  loop,
  onSaveBookmark,
  onOpenDetail
}: AudioTransportBarProps) {
  const durationSec = c.duration > 0 ? c.duration : (fallbackDurationMs ?? 0) / 1000;

  return (
    // 下・左右は safe-area（ホームバー / 横画面ノッチ）を確保して操作しやすくする
    <div className='shrink-0 border-t border-border pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))]'>
      {trackError && (
        <p className='pb-2 text-center text-sm text-destructive' role='alert'>
          {trackError}
        </p>
      )}
      {/* looping 以外は ViewerLoopRow 自身が null を返す。ここでの分岐は枠線の要否だけ */}
      {loop.range.phase === 'looping' && (
        <div className='mx-auto mb-3 w-full max-w-3xl border-b border-border pb-3'>
          <ViewerLoopRow
            range={loop.range}
            onNudge={loop.nudge}
            onSaveBookmark={onSaveBookmark}
            onOpenDetail={onOpenDetail}
            onClear={loop.clear}
            stepLabel='0.1 秒'
            tone='surface'
          />
        </div>
      )}
      <AudioSeekRow
        currentTime={c.currentTime}
        duration={durationSec}
        seek={c.seek}
        bookmarks={bookmarks}
        currentFileIndex={currentFileIndex}
        loopRange={loop.range}
      />
      <div className='mx-auto mt-1 flex w-full max-w-3xl items-center'>
        <div className='flex flex-1 items-center gap-1'>
          <Button
            variant='ghost'
            size='icon'
            aria-label={REPEAT_LABEL[repeatMode]}
            title={REPEAT_LABEL[repeatMode]}
            className={repeatMode === 'none' ? 'text-muted-foreground' : 'text-primary'}
            onClick={onCycleRepeat}
          >
            {repeatMode === 'one' ? <Repeat1 className='size-4' /> : <Repeat className='size-4' />}
          </Button>
          <ViewerLoopToggleButton phase={loop.range.phase} onClick={loop.toggle} tone='surface' />
        </div>
        <div className='flex items-center gap-2'>
          <Button
            variant='ghost'
            size='icon'
            aria-label='前のトラック'
            disabled={!hasPrev}
            onClick={onPrev}
          >
            <SkipBack className='size-5' />
          </Button>
          <Button
            variant='default'
            size='icon'
            className='size-11 rounded-full'
            aria-label={c.playing ? '一時停止' : '再生'}
            onClick={c.togglePlay}
          >
            {c.playing ? <Pause className='size-5' /> : <Play className='size-5 translate-x-px' />}
          </Button>
          <Button
            variant='ghost'
            size='icon'
            aria-label='次のトラック'
            disabled={!hasNext}
            onClick={onNext}
          >
            <SkipForward className='size-5' />
          </Button>
        </div>
        <div className='flex flex-1 items-center justify-end gap-2'>
          <Button
            variant='ghost'
            size='icon'
            aria-label={c.muted ? 'ミュート解除' : 'ミュート'}
            onClick={c.toggleMute}
          >
            {c.muted ? <VolumeX className='size-4' /> : <Volume2 className='size-4' />}
          </Button>
          <Slider
            aria-label='音量'
            className='hidden w-24 sm:flex'
            value={[c.muted ? 0 : c.volume]}
            max={1}
            step={0.05}
            onValueChange={([v]) => c.setVolume(v)}
          />
        </div>
      </div>
    </div>
  );
}
