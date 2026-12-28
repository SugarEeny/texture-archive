import type { ReactNode } from 'react';
import { MarqueeText } from '../../common/MarqueeText';
import { X, Settings, ChevronDown, ListChecks, BookmarkPlus } from 'lucide-react';
import { Button } from '../../ui/button';
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent
} from '@/components/ui/dropdown-menu';
import { ContentListDropdownItems } from '../../contents/ContentListDropdownItems';

interface Props {
  /** 表示タイトル（バリアント閲覧中は本体タイトル） */
  title: string;
  /** バリアント閲覧中のラベル（"main" / "variant1" / カスタムラベル等） */
  variantLabel?: string;
  /** 指定されるとタイトルをボタン化しバリアント切り替えモーダルを開く */
  onOpenVariants?: () => void;
  onClose: () => void;
  onOpenSettings: () => void;
  /**
   * マイリスト操作の対象。**ビューアーが開いている作品**を渡すこと —
   * キューで他作品を再生中でもタイトルだけ差し替わるので、再生中の作品にしない
   */
  contentId?: number;
  /** 指定されたときだけ「しおりを追加」ボタンを出す（他作品再生中は呼び出し側で未指定にする） */
  onAddBookmark?: () => void;
  /** 「関連作品」のボタンとメニュー。メニューの位置はこのヘッダーが基準 */
  relationMenu?: ReactNode;
}

/**
 * 音楽ビューアーのヘッダー。閉じるボタンと設定ボタンの間のタイトル部を押すと
 * バリアント切り替えモーダルを開く（フローティングバーと同じ導線）。
 * ViewerFloatingTopBar は fixed 配置・backdrop-blur 前提のため再利用せず、構成のみ揃える。
 * 上・左右はノッチ等の safe-area を確保（閉じるボタンが被らないように）。
 */
export function AudioViewerHeader({
  title,
  variantLabel,
  onOpenVariants,
  onClose,
  onOpenSettings,
  contentId,
  onAddBookmark,
  relationMenu
}: Props) {
  const displayTitle = variantLabel ? `${title} - ${variantLabel}` : title;

  return (
    <header className='relative flex shrink-0 items-center gap-2 border-b border-border pb-3 pt-[calc(0.75rem+env(safe-area-inset-top))] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))]'>
      <Button variant='ghost' size='icon' aria-label='閉じる' onClick={onClose}>
        <X className='size-5' />
      </Button>
      {onOpenVariants ? (
        <button
          type='button'
          title='バリアント切り替え'
          onClick={onOpenVariants}
          className='flex min-w-0 flex-1 items-center gap-1 self-stretch rounded-lg px-1 text-left transition-colors hover:bg-accent'
        >
          <MarqueeText text={displayTitle} className='text-base font-medium' />
          <ChevronDown className='size-3.5 shrink-0 text-muted-foreground' />
        </button>
      ) : (
        <MarqueeText
          as='h1'
          text={displayTitle}
          className='text-base font-medium'
          wrapperClassName='flex-1'
        />
      )}
      {onAddBookmark && (
        <Button
          variant='ghost'
          size='icon'
          aria-label='ブックマークを追加'
          title='ブックマークを追加'
          onClick={onAddBookmark}
        >
          <BookmarkPlus className='size-5' />
        </Button>
      )}
      {relationMenu}
      {contentId != null && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant='ghost' size='icon' title='マイリスト' aria-label='マイリスト'>
              <ListChecks className='size-5' />
            </Button>
          </DropdownMenuTrigger>
          {/* 回転サーフェスではないので Radix Portal（shadcn の既定）で問題ない */}
          <DropdownMenuContent align='end'>
            <ContentListDropdownItems contentIds={[contentId]} />
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      <Button variant='ghost' size='icon' title='設定' onClick={onOpenSettings}>
        <Settings className='size-5' />
      </Button>
    </header>
  );
}
