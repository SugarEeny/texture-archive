import { useState } from 'react';
import { Play, Pause, SkipBack, SkipForward, X } from 'lucide-react';
import { Button } from './ui/button';
import { Slider } from './ui/slider';
import { SEEKBAR_HIT_AREA } from './common/seekBarStyles';
import { QueuePopover } from './MiniPlayer/QueuePopover';
import { OverlayBadge } from './MiniPlayer/OverlayBadge';
import type { MiniPlayerTab } from './MiniPlayer/MiniPlayerPanel';
import { useMiniPlayerState } from '../hooks/useMiniPlayerState';
import { useSeekScrub } from '../hooks/viewer/useSeekScrub';

interface Props {
  /** floating = ビューアー下部の浮遊パネル / header = ヘッダー中央 */
  variant: 'floating' | 'header';
  /** スマホ横画面（浮遊パネルの compact と同じ値を渡す） */
  compact?: boolean;
}

/**
 * ヘッダー中央 / 画像ビューアーのフロートメニューに置くコンパクト再生コントロール。
 * 音声キューまたは動画 PiP がアクティブな時のみ描画され、非アクティブ時は null（レイアウト影響なし）。
 * サムネ/タイトルのクリックで再生キューのポップオーバー（`QueuePopover`）を開く。空キューなら従来どおり
 * 再生中トラックのビューアーへ直接遷移する。md 以上ではシークバーも出す。
 */
export function MiniPlayer({ variant, compact }: Props) {
  const s = useMiniPlayerState();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<MiniPlayerTab>('queue');
  const scrub = useSeekScrub((sec) => s?.seek(sec));
  if (!s) return null;

  const positionSec = scrub.scrubSec ?? s.currentTime;
  // 浮遊パネル（スマホ縦）は右にズームのボタンが並ぶので、狭い幅では曲送りを外して重なりを避ける。
  // 曲送りはパネルを開けばキューから選べる
  const skipClass = variant === 'floating' && !compact ? 'size-8 max-sm:hidden' : 'size-8';

  return (
    <div data-testid='mini-player' className='flex min-w-0 items-center gap-1'>
      {/* s をそのまま渡さない: QueuePopover は memo 化されており、
          timeupdate で毎回作り直される s オブジェクトを渡すと memo が効かなくなる */}
      <QueuePopover
        variant={variant}
        compact={compact}
        mode={s.mode}
        title={s.title}
        subtitle={s.subtitle}
        thumbnailUrl={s.thumbnailUrl}
        viewerUrl={s.viewerUrl}
        open={open}
        onOpenChange={setOpen}
        tab={tab}
        onTabChange={setTab}
      />
      <Slider
        aria-label='シーク'
        // cursor は継承プロパティなので Root への付与だけでトラック/つまみ両方に効く
        className={`hidden w-40 cursor-pointer md:flex ${SEEKBAR_HIT_AREA}`}
        value={[Math.min(positionSec, Math.max(s.duration, 1))]}
        max={Math.max(s.duration, 1)}
        step={1}
        onPointerDown={scrub.onPointerDown}
        onPointerUp={scrub.onPointerUp}
        onValueChange={scrub.onValueChange}
        onValueCommit={scrub.onValueCommit}
      />
      <Button
        variant='ghost'
        size='icon'
        className={skipClass}
        aria-label='前へ'
        disabled={!s.hasPrev}
        onClick={s.prev}
      >
        <SkipBack className='size-4' />
      </Button>
      <Button
        variant='ghost'
        size='icon'
        className='size-8'
        aria-label={s.playing ? '一時停止' : '再生'}
        onClick={s.togglePlay}
      >
        {s.playing ? <Pause className='size-4' /> : <Play className='size-4 translate-x-px' />}
      </Button>
      <Button
        variant='ghost'
        size='icon'
        className={skipClass}
        aria-label='次へ'
        disabled={!s.hasNext}
        onClick={s.next}
      >
        <SkipForward className='size-4' />
      </Button>
      <Button
        variant='ghost'
        size='icon'
        className='size-8 text-muted-foreground'
        aria-label='再生を終了'
        onClick={s.stop}
      >
        <X className='size-4' />
      </Button>
      <OverlayBadge
        onOpen={(t) => {
          setTab(t);
          setOpen(true);
        }}
      />
    </div>
  );
}
