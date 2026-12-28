import type { FactRow } from '../../../utils/collected/collectedFacts';

interface Props {
  heading: string;
  rows: FactRow[];
}

/**
 * eyebrow 見出しつきの dl 段。右パネルの「基本」「サイト固有の項目」で共用する汎用部品。
 * 行が無ければ何も描かない
 */
export function CollectedFactList({ heading, rows }: Props) {
  if (rows.length === 0) return null;
  return (
    <section className='flex flex-col gap-2'>
      <h3 className='text-[11px] font-bold tracking-[0.08em] text-muted-foreground uppercase'>
        {heading}
      </h3>
      <dl className='grid grid-cols-[96px_minmax(0,1fr)] items-baseline gap-x-3 gap-y-2'>
        {rows.map((row) => (
          <div className='contents' key={row.label}>
            <dt className='text-xs font-medium text-muted-foreground'>{row.label}</dt>
            <dd className='text-sm tabular-nums'>{row.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
