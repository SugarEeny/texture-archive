import { MarqueeText } from '../common/MarqueeText';
import { memo, useContext } from 'react';
import { useNavigate } from 'react-router-dom';
import { AudioQueueContext } from '../../contexts/PersistentAudioContext';
import { ContentTypePlaceholder } from '../common/ContentTypePlaceholder';
import { ViewerAnchoredMenu } from '../viewer/ViewerAnchoredMenu';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover';
import { BottomSheet } from '../BottomSheet';
import { MiniPlayerPanel, type MiniPlayerTab } from './MiniPlayerPanel';
import { OVERLAY_BADGE_ATTR } from './OverlayBadge';
import { useOverlayStateOptional } from '../../contexts/OverlayPlaybackContext';
import { cn } from '../../lib/utils';
import { useIsMobileLayout } from '../../hooks/useIsMobileLayout';

export interface QueuePopoverProps {
  /** floating = ビューアー下部の浮遊パネル（ViewerAnchoredMenu・上へ開く）/ header = ヘッダー中央（shadcn Popover・下へ開く） */
  variant: 'floating' | 'header';
  /** スマホ横画面（QueueList へ中継） */
  compact?: boolean;
  mode: 'audio' | 'video';
  title: string;
  subtitle: string | null;
  thumbnailUrl: string | null;
  /** 「…ビューアーを開く」の遷移先 */
  viewerUrl: string;
  /** 開閉とタブは MiniPlayer が持つ（バッジからも開くため）。memo を効かせるためプリミティブと setState だけ受ける */
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tab: MiniPlayerTab;
  onTabChange: (tab: MiniPlayerTab) => void;
}

/** バッジ（重ねタブを開く）の押下は外側クリックとして閉じない */
function keepOpenOnBadge(e: Event) {
  const target = e.target;
  if (target instanceof Element && target.closest(`[${OVERLAY_BADGE_ATTR}]`)) e.preventDefault();
}

/** 浮遊パネルのメニュー幅。層があれば重ねタブぶん広げる（詰めた表示は 1 行に操作を並べるため 580px） */
function floatingWidth(hasOverlay: boolean, compact: boolean | undefined): string {
  if (!hasOverlay) return 'w-80';
  return compact ? 'w-145' : 'w-90';
}

const TRIGGER_CLASS = 'flex min-w-0 shrink items-center gap-1 rounded-sm hover:bg-accent';

/**
 * ミニプレイヤーのサムネ/曲名トリガー + 再生キュー一覧ポップオーバー。
 *
 * **`memo` で包む**: 親の `MiniPlayer` は `AudioPlayerContext`（timeupdate）を購読し高頻度に
 * 再レンダーされる。この部品はプリミティブ props のみを受け、キューの変化は内部の
 * `AudioQueueContext` だけで読むため、memo と組み合わせて親の再生位置更新のたびに
 * 一覧側まで再レンダーが連鎖しないようにする。
 */
export const QueuePopover = memo(function QueuePopover({
  variant,
  compact,
  mode,
  title,
  subtitle,
  thumbnailUrl,
  viewerUrl,
  open,
  onOpenChange,
  tab,
  onTabChange
}: QueuePopoverProps) {
  // useMiniPlayerState と同じ流儀: Provider 外でも throw せず null 扱いにする
  const q = useContext(AudioQueueContext);
  const navigate = useNavigate();
  const overlay = useOverlayStateOptional();
  const isMobile = useIsMobileLayout();
  const hasQueue = q != null && q.queue.length > 0;
  // 層だけあってもパネルを開ける（キューが空でも重ねタブだけで開く）
  const hasOverlay = (overlay?.layers.length ?? 0) > 0;

  // サムネ / 曲名から開くときは、キューがあればキュータブ・無ければ重ねタブ
  const changeOpen = (next: boolean) => {
    if (next) onTabChange(hasQueue ? 'queue' : 'overlay');
    onOpenChange(next);
  };
  const openViewer = () => {
    onOpenChange(false);
    navigate(viewerUrl);
  };

  const body = (
    <>
      {thumbnailUrl ? (
        <img
          src={thumbnailUrl}
          alt=''
          draggable={false}
          className='size-9 shrink-0 rounded-sm object-cover'
        />
      ) : (
        <div className='size-9 shrink-0 overflow-hidden rounded-sm'>
          <ContentTypePlaceholder contentTypeId={mode} iconSize={16} />
        </div>
      )}
      <span className='hidden min-w-0 max-w-40 flex-col items-start sm:flex md:max-w-56'>
        <MarqueeText text={title} className='text-sm leading-tight' wrapperClassName='max-w-full' />
        {subtitle && (
          <span data-testid='mini-player-subtitle' className='block max-w-full min-w-0'>
            <MarqueeText text={subtitle} className='text-xs leading-tight text-muted-foreground' />
          </span>
        )}
      </span>
    </>
  );

  // 空キュー（動画 PiP 単発など）はポップオーバーを出さず、従来どおりビューアーへ直行する
  if (!hasQueue && !hasOverlay) {
    return (
      <button
        type='button'
        aria-label='ビューアーを開く'
        title={title}
        className={TRIGGER_CLASS}
        onClick={() => navigate(viewerUrl)}
      >
        {body}
      </button>
    );
  }

  const panel = (
    <MiniPlayerPanel
      variant={variant}
      tab={tab}
      onTabChange={onTabChange}
      compact={compact}
      mode={mode}
      onOpenViewer={openViewer}
    />
  );

  if (variant === 'floating') {
    return (
      <ViewerAnchoredMenu
        open={open}
        onDismiss={() => onOpenChange(false)}
        anchor='container'
        align='start'
        contentClassName={cn('mb-2 max-w-[calc(100vw-2rem)]', floatingWidth(hasOverlay, compact))}
        // Portal を使わない: SP 縦持ちの CSS 回転サーフェス（useRotateFullscreen.ts）の中では
        // Portal 先の document.body が回転を継承しないため、ここは ViewerAnchoredMenu
        // （absolute パネル、サーフェス内蔵）を使う
        trigger={
          <button
            type='button'
            aria-label='再生キューを開く'
            title={title}
            className={TRIGGER_CLASS}
            onClick={() => changeOpen(!open)}
          >
            {body}
          </button>
        }
      >
        {panel}
      </ViewerAnchoredMenu>
    );
  }

  if (isMobile) {
    return (
      <>
        <button
          type='button'
          aria-label='再生キューを開く'
          title={title}
          className={TRIGGER_CLASS}
          onClick={() => changeOpen(true)}
        >
          {body}
        </button>
        <BottomSheet open={open} onOpenChange={onOpenChange} title='再生キュー'>
          {panel}
        </BottomSheet>
      </>
    );
  }

  return (
    <Popover open={open} onOpenChange={changeOpen}>
      <PopoverTrigger asChild>
        {/* onClick は付けない。asChild では Radix が Trigger 自身の onClick で開閉を駆動する
            （二重に onClick を足すと同一クリックで開いて閉じるまで進んでしまう） */}
        <button type='button' aria-label='再生キューを開く' title={title} className={TRIGGER_CLASS}>
          {body}
        </button>
      </PopoverTrigger>
      <PopoverContent
        align='start'
        className='z-1001 w-90 max-w-[calc(100vw-2rem)] p-1'
        onInteractOutside={keepOpenOnBadge}
      >
        {panel}
      </PopoverContent>
    </Popover>
  );
});
