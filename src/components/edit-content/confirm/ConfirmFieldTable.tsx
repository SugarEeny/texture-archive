import { ArrowRight } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '../../../lib/utils';
import type { ConfirmRow } from './buildEditConfirmView';
import type { ConfirmEntitySources } from './confirmEntityVisual';
import { ConfirmValue } from './ConfirmValue';

const ROW_BORDER = 'border-b border-border/60 last:border-b-0';

/** ラベル列（104px）+ 内容の 1 行。タグ・記事・その他の行も同じ形にそろえる */
export function ConfirmLabelRow({
  label,
  children,
  className
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'grid grid-cols-[104px_1fr] items-start gap-x-3 py-2 text-sm',
        ROW_BORDER,
        className
      )}
    >
      <span className='pt-px text-xs text-muted-foreground'>{label}</span>
      <div className='min-w-0'>{children}</div>
    </div>
  );
}

const OLD = 'text-muted-foreground line-through decoration-muted-foreground/60';
const NEW = 'font-semibold';

function ShortRow({ row, sources }: { row: ConfirmRow; sources: ConfirmEntitySources }) {
  return (
    <ConfirmLabelRow label={row.label} className='items-center'>
      <div data-layout='short' className='flex flex-wrap items-center gap-x-2 gap-y-1'>
        <ConfirmValue value={row.old} sources={sources} className={OLD} />
        <ArrowRight className='size-3.5 shrink-0 text-muted-foreground' aria-hidden />
        <ConfirmValue value={row.new} sources={sources} className={NEW} />
        {row.note && <span className='ml-1 text-[11px] text-muted-foreground'>{row.note}</span>}
      </div>
    </ConfirmLabelRow>
  );
}

function LongRow({ row, sources }: { row: ConfirmRow; sources: ConfirmEntitySources }) {
  const wrap = row.key === 'url' ? 'break-all' : 'break-words';
  return (
    <div
      data-layout='long'
      className={cn(
        'grid grid-cols-[104px_1fr_16px_1fr] items-start gap-x-3 py-2 text-sm',
        // 狭い時は旧の下に「→ 新」を積む
        '@max-[480px]:grid-cols-[104px_1fr] @max-[480px]:gap-y-1',
        ROW_BORDER
      )}
    >
      <span className='pt-px text-xs text-muted-foreground'>{row.label}</span>
      <ConfirmValue value={row.old} sources={sources} className={cn(OLD, wrap, 'min-w-0')} />
      <ArrowRight
        className='mt-0.5 size-3.5 text-muted-foreground @max-[480px]:hidden'
        aria-hidden
      />
      <span className={cn('min-w-0 @max-[480px]:col-start-2', wrap)}>
        <span className='hidden text-muted-foreground @max-[480px]:inline' aria-hidden>
          →{' '}
        </span>
        <ConfirmValue value={row.new} sources={sources} className={NEW} />
      </span>
    </div>
  );
}

/** 基本情報の「旧 → 新」の表。短い値は 1 行、長い値は旧 | → | 新の 2 列（狭い時は縦 2 段） */
export function ConfirmFieldTable({
  rows,
  sources
}: {
  rows: ConfirmRow[];
  sources: ConfirmEntitySources;
}) {
  return (
    <div className='@container flex flex-col'>
      {rows.map((row) =>
        row.layout === 'long' ? (
          <LongRow key={row.key} row={row} sources={sources} />
        ) : (
          <ShortRow key={row.key} row={row} sources={sources} />
        )
      )}
    </div>
  );
}
