import type { ComponentProps, ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface Props extends ComponentProps<'div'> {
  /** 下に残す段。ボタンのほか、押した結果のエラーもここに置く（スクロール位置に関係なく見えるように） */
  footer: ReactNode;
  /** 余白を詰める（スマホだけで出す窓用） */
  compact?: boolean;
}

/**
 * `UnifiedModal` の中身を「スクロールする本文 + 下に残るボタンの段」に分ける。
 *
 * カード（`UnifiedModal` の `className`）は **`flex max-h-full flex-col`** にし、余白と `overflow-y-auto` は
 * 付けない（どちらもここが持つ）。カード自身をスクロールさせると、ボタンも一緒に流れて見えなくなる。
 */
export function ModalScrollLayout({
  footer,
  compact = false,
  className,
  children,
  ...props
}: Props) {
  return (
    <div className={cn('flex min-h-0 flex-col', className)} {...props}>
      {/* scroll-py: 中の要素を見える位置まで動かしたとき、区切り線にくっつけない */}
      <div
        data-testid='modal-scroll-body'
        className={cn('min-h-0 scroll-py-4 overflow-y-auto', compact ? 'p-4' : 'px-6 pt-6 pb-4')}
      >
        {children}
      </div>
      <div className={cn('shrink-0 border-t border-border', compact ? 'px-4 py-3' : 'px-6 py-4')}>
        {footer}
      </div>
    </div>
  );
}
