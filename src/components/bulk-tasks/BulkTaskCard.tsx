import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface Badge {
  label: string;
  /** true なら「実行中」等の強調表示（`--primary-soft` 面）。既定は控えめな `--muted` */
  active?: boolean;
}

interface Props {
  icon: LucideIcon;
  title: string;
  description: string;
  /** 省略するとバッジを描かない（例: 件数がまだ取れていない） */
  badge?: Badge;
  /** 本文の最後に置く。左右の組み立ては呼び出し側に任せる */
  footer: ReactNode;
  children: ReactNode;
}

/**
 * 一括処理カードの殻（管理 > 一括処理 / 設定 > ComicInfo が共用）。
 *
 * **開閉の chevron は持たない。** 処理が 1 件しか無いうちは常時展開で十分で、
 * 折りたたみを持たせても押す手間が増えるだけ（デザイン案 C-1 で合意済み）。
 */
export function BulkTaskCard({ icon: Icon, title, description, badge, footer, children }: Props) {
  return (
    <div className='rounded-xl border border-border bg-card'>
      <div className='flex items-center gap-3 p-4'>
        <Icon size={16} className='shrink-0 text-muted-foreground' />
        <p className='flex-1 text-base font-semibold'>{title}</p>
        {badge && (
          <span
            className={cn(
              'inline-flex h-5 shrink-0 items-center rounded-full px-2 text-[11px] leading-none font-medium',
              badge.active ? 'bg-primary-soft text-primary' : 'bg-muted text-muted-foreground'
            )}
          >
            {badge.label}
          </span>
        )}
      </div>
      <div className='h-px bg-border' />
      <div className='flex flex-col gap-6 p-4'>
        <p className='text-sm text-muted-foreground'>{description}</p>
        {children}
        {footer}
      </div>
    </div>
  );
}
