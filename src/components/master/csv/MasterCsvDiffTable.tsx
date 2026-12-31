import { Fragment } from 'react';
import type { MasterCsvDiffField, MasterCsvDiffRow, MasterCsvRef } from '@/types/masterCsv';
import { MasterCsvNamedId } from './MasterCsvNamedId';

/** 差分の片側の値。他のレコードを ID で指す列（refs つき）は、名前と ID で出す */
function DiffValue({ value, refs }: { value: string; refs?: readonly MasterCsvRef[] }) {
  if (!value) return '（空）';
  if (!refs) return value;
  return refs.map((ref, i) => (
    <Fragment key={ref.id}>
      {i > 0 && '、'}
      <MasterCsvNamedId {...ref} />
    </Fragment>
  ));
}

function DiffCells({ field }: { field: MasterCsvDiffField }) {
  return (
    <>
      <td className='px-2 py-1.5 align-top text-muted-foreground'>{field.column}</td>
      <td className='px-2 py-1.5'>
        <span className='text-muted-foreground line-through'>
          <DiffValue value={field.before} refs={field.refs?.before} />
        </span>
        <span className='mx-1.5'>→</span>
        <span>
          <DiffValue value={field.after} refs={field.refs?.after} />
        </span>
      </td>
    </>
  );
}

/** 下見の差分の表。実際に変わる行だけを旧→新で並べる */
export function MasterCsvDiffTable({ diffs }: { diffs: readonly MasterCsvDiffRow[] }) {
  if (diffs.length === 0) {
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
          {diffs.map((row) =>
            row.fields.map((field, i) => (
              <tr key={`${row.line}-${field.column}`}>
                {i === 0 && (
                  <>
                    <td className='px-2 py-1.5 align-top' rowSpan={row.fields.length}>
                      {row.line}
                    </td>
                    <td className='px-2 py-1.5 align-top' rowSpan={row.fields.length}>
                      {row.id === null ? (
                        '（新規）'
                      ) : (
                        <MasterCsvNamedId id={row.id} name={row.label} />
                      )}
                    </td>
                  </>
                )}
                <DiffCells field={field} />
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
