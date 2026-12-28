import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export type AudioSideTab = 'queue' | 'bookmarks';

interface Props {
  tab: AudioSideTab;
  onTabChange: (tab: AudioSideTab) => void;
  /** 「しおり」タブのラベルに添える件数。0 件でも「しおり」だけ出してタブ自体は消さない */
  bookmarkCount: number;
  queueContent: ReactNode;
  bookmarkContent: ReactNode;
}

/**
 * 音楽ビューアーの右ペイン。「キュー / しおり」の2タブ切替シェル。
 *
 * **選択状態は呼び出し側（AudioViewerBody）の useState で持つ**（このコンポーネントは
 * controlled）。動画の一覧パネルのようなモジュールストアにしないのは、音声の「しおり」は
 * 開いている作品スコープで、作品が変わればビューアーごと作り直され useState で正しく畳まれるため。
 */
export function AudioSidePanel({
  tab,
  onTabChange,
  bookmarkCount,
  queueContent,
  bookmarkContent
}: Props) {
  return (
    // 親の残り高さいっぱいにし、タブは固定・中身だけスクロールする。
    // PC のしおりタブは一覧と詳細が別々にスクロールするので、ここでは切らない
    <div className='flex h-full flex-col'>
      {/* 帯なので面は敷かない（design_system §6.3）。1px の下線だけで分ける */}
      <div
        role='tablist'
        className='flex shrink-0 items-center gap-1 border-b border-border py-2 pl-4'
      >
        <TabButton label='キュー' active={tab === 'queue'} onClick={() => onTabChange('queue')} />
        <TabButton
          label={bookmarkCount > 0 ? `ブックマーク ${bookmarkCount}` : 'ブックマーク'}
          active={tab === 'bookmarks'}
          onClick={() => onTabChange('bookmarks')}
        />
      </div>
      <div
        className={cn(
          'min-h-0 flex-1 overflow-y-auto',
          tab === 'bookmarks' && 'md:overflow-visible'
        )}
      >
        {tab === 'queue' ? queueContent : bookmarkContent}
      </div>
    </div>
  );
}

function TabButton({
  label,
  active,
  onClick
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type='button'
      role='tab'
      aria-selected={active}
      onClick={onClick}
      className={cn(
        'flex h-7 shrink-0 items-center rounded-lg px-2.5 text-sm transition-colors',
        active
          ? 'bg-primary-soft font-semibold text-primary'
          : 'text-muted-foreground hover:bg-accent hover:text-foreground'
      )}
    >
      {label}
    </button>
  );
}
