import { Pause, Play } from 'lucide-react';
import { ViewerSeekBar } from '../viewer/ViewerSeekBar';
import { Button } from '../ui/button';
import { formatTime } from '../../utils/formatTime';
import { SeekTimeInput } from './SeekTimeInput';
import type { usePreviewVideoTransport } from './usePreviewVideoTransport';

type Transport = ReturnType<typeof usePreviewVideoTransport>;

interface Props {
  transport: Transport;
}

function PlayButton({ transport, className }: Props & { className: string }) {
  const { isPlaying, togglePlay } = transport;
  const Icon = isPlaying ? Pause : Play;
  return (
    <Button
      type='button'
      variant='outline'
      size='icon'
      aria-label={isPlaying ? '一時停止' : '再生'}
      onClick={togglePlay}
      className={className}
    >
      <Icon className='size-4' />
    </Button>
  );
}

/**
 * 動画プレビューの操作帯。1 行目 [時刻入力][シークバー][総時間]、2 行目 ▶ │ -60s … -1f │ +1f … +60s。
 * SP（max-sm:）は ▶ が 1 行目の先頭へ移り、8 ボタンは 44px の 4 列 2 行になる（▶ は DOM に 2 つ、片方は常に hidden）。
 * メタデータが読めるまで（duration が 0 の間）コマ送りと時刻入力は無効。
 */
export function VideoTransport({ transport }: Props) {
  const { duration, currentTime, scrub, steps, step } = transport;
  const ready = duration > 0;
  return (
    <div className='flex flex-col gap-3'>
      <div className='flex items-center gap-2 sm:gap-3'>
        <PlayButton transport={transport} className='size-11 shrink-0 rounded-lg sm:hidden' />
        <SeekTimeInput
          value={transport.seekText}
          onChange={transport.setSeekText}
          onCommit={transport.commitSeekText}
          onCancel={transport.cancelSeekText}
          disabled={!ready}
        />
        <div className='min-w-0 grow'>
          <ViewerSeekBar
            min={0}
            max={ready ? duration : 1}
            step={0.01}
            value={scrub.scrubSec ?? currentTime}
            ariaLabel='再生位置のシークバー'
            onValueChange={(v) => scrub.onValueChange([v])}
            onValueCommit={(v) => scrub.onValueCommit([v])}
            onPointerDown={scrub.onPointerDown}
            onPointerUp={scrub.onPointerUp}
          />
        </div>
        <span className='shrink-0 text-xs font-medium text-muted-foreground tabular-nums'>
          {formatTime(duration)}
        </span>
      </div>
      <div className='grid grid-cols-4 gap-1 sm:flex sm:items-center sm:justify-center'>
        <PlayButton transport={transport} className='size-[30px] rounded-lg max-sm:hidden' />
        <span className='mx-1 h-5 w-px bg-border max-sm:hidden' aria-hidden />
        {steps.map((s, i) => (
          <StepGroup key={s.label} index={i}>
            <Button
              type='button'
              variant='ghost'
              disabled={!ready}
              onClick={() => step(s.deltaSec)}
              className='h-11 rounded-lg px-0 tabular-nums sm:h-[30px] sm:px-2 sm:text-xs'
            >
              {s.label}
            </Button>
          </StepGroup>
        ))}
      </div>
    </div>
  );
}

/** 4 個目と 5 個目の間にだけ区切り線（PC のみ）を挟む */
function StepGroup({ index, children }: { index: number; children: React.ReactNode }) {
  return (
    <>
      {index === 4 && <span className='mx-1 h-5 w-px bg-border max-sm:hidden' aria-hidden />}
      {children}
    </>
  );
}
