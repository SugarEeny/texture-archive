import type { ReactNode } from 'react';
import { cn } from '../../lib/utils';

interface Props {
  /**
   * default = 作品タグ（muted 面）。
   * accent  = 人・役割（primary-soft 面 + primary 文字）。「押すと辿れる」ことを示す。
   */
  variant?: 'default' | 'accent';
  className?: string;
  children: ReactNode;
}

/**
 * タグの唯一の形（docs/design_system.md §7.3）。
 *
 * 役割は「作品タグ」と「人・役割」の2つしかないので、形も2つに絞る。
 * pill・高さ 22px・micro(11px)・**枠線なし**。
 *
 * これを作るまで、同じ役割に対して4通りの実装が並存していた:
 *   rounded-full/bg-muted/10px（一覧のタグ）/ rounded-sm/bg-primary-10/10px（一覧のクリエイター）
 *   px-3 py-1/border/12px（詳細のタグ）/ 上2つのプレビュー版
 * 結果として、同じタグが一覧と詳細で別物に見えていた。
 *
 * 画像の上に重ねるバッジは別部品（ThumbnailBadges の chip）。あちらは角 4px で固定色。
 */
export function Tag({ variant = 'default', className, children }: Props) {
  return (
    <span
      data-testid='tag'
      data-variant={variant}
      className={cn(
        'inline-flex h-5.5 shrink-0 items-center rounded-full px-2.5 text-[11px] font-medium whitespace-nowrap',
        variant === 'accent' ? 'bg-primary-soft text-primary' : 'bg-muted text-muted-foreground',
        className
      )}
    >
      {children}
    </span>
  );
}
