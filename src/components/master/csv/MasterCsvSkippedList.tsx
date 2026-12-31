import type { MasterCsvSkippedRow } from '@/types/masterCsv';
import { MasterCsvNamedId } from './MasterCsvNamedId';

/** 登録済みなので取り込まない行。何が入らないのかを、相手の名前と ID つきで全部見せる */
export function MasterCsvSkippedList({ rows }: { rows: readonly MasterCsvSkippedRow[] }) {
  if (rows.length === 0) return null;
  return (
    <div className='rounded-lg border border-border px-3 py-2'>
      <p className='text-sm font-medium'>スキップする行（登録済みのため取り込みません）</p>
      <ul aria-label='スキップする行' className='mt-1.5 max-h-48 space-y-1 overflow-y-auto text-xs'>
        {rows.map((row) => (
          <li key={row.line} className='flex gap-2'>
            <span className='shrink-0 text-muted-foreground'>{row.line}行目</span>
            <span>
              {row.label} → {row.reason === 'same' && '登録済みの '}
              <MasterCsvNamedId {...row.existing} />
              {row.reason === 'alias' && ' の別名として登録済み'}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
