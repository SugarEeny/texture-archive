import type { ReactNode } from 'react';
import { X, Settings, ChevronDown } from 'lucide-react';
import { Button } from '../ui/button';
import { ViewerListMenu } from './ViewerListMenu';
import {
  FLOATING_SURFACE,
  FLOATING_COMPACT_WIDTH,
  FLOATING_COMPACT_EDGE_GAP,
  FLOATING_ICON,
  FLOATING_TEXT_STRONG,
  FLOATING_TEXT_MUTED,
  FLOATING_HOVER
} from './floatingMenuStyles';

interface Props {
  title: string;
  subtitle?: string;
  visible: boolean;
  onClose: () => void;
  onOpenSettings: () => void;
  /** バリアント表示中のラベル（"main" / "variant1" / カスタムラベル等） */
  variantLabel?: string;
  /** 指定されるとタイトルをボタン化しバリアント切り替えモーダルを開く */
  onOpenVariants?: () => void;
  /**
   * compact=true: スマホ横画面用。下部パネルと同幅・同 safe-area で揃える。
   * top/width/padding を縮小し、左右 safe-area は inline style で確保する。
   */
  compact?: boolean;
  /** 渡すとマイリストメニューを設定ボタンの左に出す（作品単位のお気に入り / ブックマーク） */
  contentId?: number;
  /** 「関連作品」のボタンとメニュー（ViewerRelationMenu）。マイリストの左に置く */
  relationMenu?: ReactNode;
}

export function ViewerFloatingTopBar({
  title,
  subtitle,
  visible,
  onClose,
  onOpenSettings,
  variantLabel,
  onOpenVariants,
  compact = false,
  contentId,
  relationMenu
}: Props) {
  const visClass = visible
    ? 'opacity-100 translate-y-0 backdrop-blur-[24px] pointer-events-auto'
    : 'opacity-0 -translate-y-4 backdrop-blur-0 pointer-events-none';

  const positionCls = compact
    ? ''
    : 'top-[calc(1.5rem+var(--viewer-safe-top))] w-[calc(100%-2rem)]';

  const displayTitle = variantLabel ? `${title} - ${variantLabel}` : title;

  const titleBlock = (
    <>
      <span className='flex items-center gap-1 min-w-0'>
        <span className={`${FLOATING_TEXT_STRONG} font-bold text-base leading-tight truncate`}>
          {displayTitle}
        </span>
        {onOpenVariants && <ChevronDown className={`size-3.5 ${FLOATING_TEXT_MUTED} shrink-0`} />}
      </span>
      {subtitle && (
        <span
          data-testid='top-bar-subtitle'
          className={`${FLOATING_TEXT_MUTED} text-[10px] tracking-widest truncate`}
        >
          {subtitle}
        </span>
      )}
    </>
  );

  return (
    <div
      data-testid='viewer-top-bar'
      className={`fixed left-1/2 -translate-x-1/2 max-w-4xl z-[70] has-[[data-relation-menu]]:z-[75] rounded-xl transition-all duration-200 ${positionCls} ${visClass}`}
      style={
        compact ? { width: FLOATING_COMPACT_WIDTH, top: FLOATING_COMPACT_EDGE_GAP } : undefined
      }
    >
      <div
        className={`${FLOATING_SURFACE} rounded-xl py-3 flex items-center justify-between shadow-overlay`}
        style={
          compact
            ? { paddingLeft: '0.75rem', paddingRight: '0.75rem' }
            : { paddingLeft: '1rem', paddingRight: '1rem' }
        }
      >
        <div className='flex items-center gap-3 min-w-0 flex-1'>
          <Button
            variant='ghost'
            size='icon'
            onClick={onClose}
            title='閉じる'
            className={`shrink-0 ${FLOATING_ICON}`}
          >
            <X className='size-5' />
          </Button>
          {onOpenVariants ? (
            <button
              type='button'
              title='バリアント切り替え'
              onClick={onOpenVariants}
              className={`flex flex-col justify-center min-w-0 flex-1 self-stretch text-left rounded-lg px-1 ${FLOATING_HOVER} transition-colors`}
            >
              {titleBlock}
            </button>
          ) : (
            <div className='flex flex-col justify-center min-w-0 flex-1 px-1'>{titleBlock}</div>
          )}
        </div>
        <div className='flex shrink-0 items-center gap-1'>
          {relationMenu}
          {contentId != null && <ViewerListMenu contentId={contentId} />}
          <Button
            variant='ghost'
            size='icon'
            onClick={onOpenSettings}
            title='設定'
            className={FLOATING_ICON}
          >
            <Settings className='size-5' />
          </Button>
        </div>
      </div>
    </div>
  );
}
