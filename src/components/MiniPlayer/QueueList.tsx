import { useEffect, useMemo, useRef } from 'react';
import { Maximize2 } from 'lucide-react';
import { cn } from '../../lib/utils';
import { QueueTrackRow } from './QueueTrackRow';
import { commonTrackArtist } from '../../utils/audioTrackLabel';
import { queueRowId, type AudioQueueItem } from '../../utils/audioQueue';
import { FLOATING_DIVIDER, FLOATING_HOVER } from '../viewer/floatingMenuStyles';

export interface QueueListProps {
  queue: AudioQueueItem[];
  currentIndex: number;
  isMixed: boolean;
  surface: 'floating' | 'popover';
  /** スマホ横画面。一覧の高さ上限を詰める */
  compact?: boolean;
  /** 「…ビューアーを開く」の文言。audio → 「音楽ビューアーを開く」/ video → 「動画ビューアーを開く」 */
  mode: 'audio' | 'video';
  onPlayAt: (index: number) => void;
  onRemove: (index: number) => void;
  onOpenViewer: () => void;
}

/**
 * ミニプレイヤーのトラック一覧ポップオーバー（承認済み案 B「フッターボタン」）。
 *
 * トラック行の一覧 → 区切り線 → 全幅の「…ビューアーを開く」行。フッター行はスクロール
 * 容器の外に置き常に見える。空キューの分岐はここでは持たない（呼び出し側で開閉判断する）。
 */
export function QueueList({
  queue,
  currentIndex,
  isMixed,
  surface,
  compact = false,
  mode,
  onPlayAt,
  onRemove,
  onOpenViewer
}: QueueListProps) {
  const listRef = useRef<HTMLDivElement>(null);
  // 全曲同じアーティストなら各行に出さない（QueuePanel.tsx と同じ規則）
  const showTrackArtist = useMemo(() => commonTrackArtist(queue) === null, [queue]);

  // ポップオーバーが開くたびにこのコンポーネントがマウントされる前提（deps は空）。
  // 再生中が無ければ何もしない
  useEffect(() => {
    const active = listRef.current?.querySelector('[data-active]');
    active?.scrollIntoView({ block: 'nearest' });
  }, []);

  return (
    <div>
      <div
        ref={listRef}
        data-testid='mini-queue-list'
        className={cn(
          'flex flex-col gap-0.5 overflow-y-auto p-1',
          // viewport 単位（100vh 等）は使わない: SP 縦持ちの回転サーフェス
          // （useRotateFullscreen.ts の ROTATED_STYLE）では height: 100vw に
          // 差し替わるため、100vh が画面の高さと一致しない。px 固定にする
          compact ? 'max-h-[168px]' : 'max-h-[300px]'
        )}
      >
        {queue.map((item, index) => (
          <QueueTrackRow
            key={queueRowId(item)}
            item={item}
            index={index}
            isActive={index === currentIndex}
            isMixed={isMixed}
            showTrackArtist={showTrackArtist}
            surface={surface}
            onPlayAt={onPlayAt}
            onRemove={onRemove}
          />
        ))}
      </div>
      {/* 区切り線はボタンと分ける（角丸のボタンに border-t を付けると角に沿って曲がる） */}
      <div
        className={cn('border-t', surface === 'floating' ? FLOATING_DIVIDER : 'border-border')}
      />
      <button
        type='button'
        className={cn(
          'flex w-full items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm',
          surface === 'floating' ? FLOATING_HOVER : 'hover:bg-accent'
        )}
        onClick={onOpenViewer}
      >
        <Maximize2 className='size-4' />
        {mode === 'video' ? '動画ビューアーを開く' : '音楽ビューアーを開く'}
      </button>
    </div>
  );
}
