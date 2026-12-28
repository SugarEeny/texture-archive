import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';

/**
 * 統計ページの節を組む枠。意匠は storage の各カード（`bg-card` + `border-border`）と揃える。
 *
 * - {@link SectionGroup} … 節そのもの。見出し 1 つと複数のカードを束ねる
 * - {@link SectionCard}  … 節の中の 1 枚。グラフや一覧を入れる
 * - {@link SectionSkeleton} … 取得前の場所取り
 */

interface SectionGroupProps {
  title: string;
  icon?: LucideIcon;
  /** 見出しの右に添える一言（集計の但し書きなど） */
  note?: string;
  children: ReactNode;
}

export function SectionGroup({ title, icon: Icon, note, children }: SectionGroupProps) {
  return (
    <section aria-label={title} className='space-y-3'>
      <div className='flex items-baseline justify-between gap-2'>
        <h2 className='flex items-center gap-2 text-sm font-medium'>
          {Icon && <Icon size={16} className='shrink-0' />}
          {title}
        </h2>
        {note && <span className='text-xs text-muted-foreground'>{note}</span>}
      </div>
      {children}
    </section>
  );
}

interface SectionCardProps {
  title: string;
  /** 見出しの右端に置く値（合計など）。数値は等幅で出す */
  aside?: string;
  /** 見出しの下に置く補足 */
  description?: string;
  children: ReactNode;
  className?: string;
}

export function SectionCard({ title, aside, description, children, className }: SectionCardProps) {
  return (
    <section className={`rounded-lg border border-border bg-card p-4 ${className ?? ''}`}>
      <div className='flex items-baseline justify-between gap-2'>
        <h3 className='text-sm font-medium'>{title}</h3>
        {aside && (
          <span className='shrink-0 text-sm tabular-nums text-muted-foreground'>{aside}</span>
        )}
      </div>
      {description && <p className='mt-1 text-xs text-muted-foreground'>{description}</p>}
      <div className='mt-3'>{children}</div>
    </section>
  );
}

/**
 * 取得前の場所取り。**見出しを持たない** —
 * 非 admin が 403 を受け取るまでの一瞬だけ「金銭・コスパ」の節名が見えるのを避ける。
 * 塗りは ChartFrame のプレースホルダーと同じ `bg-muted` + `animate-pulse`。
 */
export function SectionSkeleton({ height = 120 }: { height?: number }) {
  return (
    <div
      data-testid='section-skeleton'
      aria-hidden='true'
      style={{ height }}
      className='w-full animate-pulse rounded-lg bg-muted'
    />
  );
}
