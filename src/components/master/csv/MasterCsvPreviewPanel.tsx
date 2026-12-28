import { TriangleAlert, CircleAlert } from 'lucide-react';
import type { MasterCsvPlanDto, MasterCsvRowError } from '@/types/masterCsv';

/**
 * 下見の結果。**実際に変わる行だけ**を旧→新で並べる。
 *
 * all-or-nothing なので、エラーは「先頭数件」ではなく**全件**出す
 * （全部直さないと進めないのに全部見えない、という矛盾を作らない）。
 */

interface Props {
  plan: MasterCsvPlanDto;
}

/** 1列が全行の何割で変わったら人に確かめてもらうか（文字化けや書式変質の検知） */
const SUSPICIOUS_RATIO = 0.2;

function whereOf(item: MasterCsvRowError): string {
  const line = item.line === null ? 'ファイル全体' : `${item.line}行目`;
  return item.column ? `${line} / ${item.column}` : line;
}

function IssueList({ items, tone }: { items: MasterCsvRowError[]; tone: 'error' | 'warning' }) {
  if (items.length === 0) return null;
  const isError = tone === 'error';
  const Icon = isError ? CircleAlert : TriangleAlert;
  return (
    <div
      className={`rounded-lg border px-3 py-2 ${
        isError ? 'border-destructive/40 bg-destructive/10' : 'border-warning/40'
      }`}
    >
      <p
        className={`flex items-center gap-1.5 text-sm font-medium ${
          isError ? 'text-destructive' : 'text-warning'
        }`}
      >
        <Icon size={14} />
        {isError ? `エラー ${items.length}件` : `注意 ${items.length}件`}
      </p>
      <ul className='mt-1.5 max-h-48 space-y-1 overflow-y-auto text-xs'>
        {items.map((item, i) => (
          <li key={`${item.line}-${item.column}-${i}`} className='flex gap-2'>
            <span className='shrink-0 text-muted-foreground'>{whereOf(item)}</span>
            <span className={isError ? 'text-destructive' : 'text-foreground/80'}>
              {item.message}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function SummaryRow({ plan }: Props) {
  const total = plan.summary.created + plan.summary.updated + plan.summary.unchanged;
  return (
    <div className='flex flex-wrap items-center gap-x-4 gap-y-1 text-sm'>
      <span>
        新規 <b className='text-primary'>{plan.summary.created}</b>
      </span>
      <span>
        更新 <b className='text-primary'>{plan.summary.updated}</b>
      </span>
      <span className='text-muted-foreground'>変更なし {plan.summary.unchanged}</span>
      {plan.summary.untouched > 0 && (
        <span className='text-muted-foreground'>
          CSV に無い既存 {plan.summary.untouched} 件は変更しません
        </span>
      )}
      <span className='sr-only'>{`合計 ${total} 行`}</span>
    </div>
  );
}

function ColumnCounts({ plan }: Props) {
  const changedRows = plan.summary.updated;
  const suspicious = Object.entries(plan.changedColumnCounts).filter(
    ([, count]) => changedRows > 0 && count / changedRows > SUSPICIOUS_RATIO
  );
  if (Object.keys(plan.changedColumnCounts).length === 0) return null;
  return (
    <div className='text-xs text-muted-foreground'>
      列ごとの変更:{' '}
      {Object.entries(plan.changedColumnCounts)
        .map(([column, count]) => `${column} ${count}件`)
        .join(' / ')}
      {suspicious.length > 0 && (
        <span className='ml-1 text-warning'>
          — {suspicious.map(([c]) => c).join('・')} が大きく変わっています。文字化けや書式の変換が
          起きていないか確かめてください
        </span>
      )}
    </div>
  );
}

function DiffTable({ plan }: Props) {
  if (plan.diffs.length === 0) {
    return <p className='text-sm text-muted-foreground'>変更はありません。</p>;
  }
  return (
    <div className='overflow-x-auto rounded-lg border border-border'>
      <table className='w-full min-w-[32rem] text-xs'>
        <thead className='bg-muted text-muted-foreground'>
          <tr>
            <th className='px-2 py-1.5 text-left font-medium'>行</th>
            <th className='px-2 py-1.5 text-left font-medium'>対象</th>
            <th className='px-2 py-1.5 text-left font-medium'>列</th>
            <th className='px-2 py-1.5 text-left font-medium'>変更</th>
          </tr>
        </thead>
        <tbody className='divide-y divide-border'>
          {plan.diffs.map((row) =>
            row.fields.map((field, i) => (
              <tr key={`${row.line}-${field.column}`}>
                {i === 0 && (
                  <>
                    <td className='px-2 py-1.5 align-top' rowSpan={row.fields.length}>
                      {row.line}
                    </td>
                    <td className='px-2 py-1.5 align-top' rowSpan={row.fields.length}>
                      {row.id === null ? '（新規）' : row.label}
                    </td>
                  </>
                )}
                <td className='px-2 py-1.5 text-muted-foreground'>{field.column}</td>
                <td className='px-2 py-1.5'>
                  <span className='text-muted-foreground line-through'>
                    {field.before || '（空）'}
                  </span>
                  <span className='mx-1.5'>→</span>
                  <span>{field.after || '（空）'}</span>
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

export function MasterCsvPreviewPanel({ plan }: Props) {
  return (
    <div className='flex flex-col gap-3'>
      <SummaryRow plan={plan} />
      <ColumnCounts plan={plan} />
      {plan.ignoredColumns.length > 0 && (
        <p className='text-xs text-muted-foreground'>
          無視した列: {plan.ignoredColumns.join('・')}
        </p>
      )}
      <IssueList items={plan.errors} tone='error' />
      <IssueList items={plan.warnings} tone='warning' />
      <DiffTable plan={plan} />
      {plan.diffTruncated > 0 && (
        <p className='text-xs text-muted-foreground'>
          ほか {plan.diffTruncated} 行の変更があります。
        </p>
      )}
    </div>
  );
}
