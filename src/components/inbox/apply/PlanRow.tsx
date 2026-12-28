import { PlanCell } from './PlanCell';
import type { RowPlan } from '../../../services/api/inboxApplyApi';

interface Props {
  row: RowPlan;
}

/**
 * 反映の明細1件。題名が変わる行（`changes` に `key: 'title'` の `replaces` があり、
 * 旧題名（`before`）が分かるもの）だけ、見出しを2段（旧題名に取り消し線 + 新しい題名）にする。
 * それ以外は `contentTitle` の1段。題名の変更は見出しで見せているので、変更点の
 * cell（`PlanCell`）からは除く。
 *
 * `[content-visibility:auto]` は既存 `PlanPreview` の最適化を継ぐ（「すべて読み込む」で
 * 数千行になりうるため）。2段見出しの分、高さの目安を 80px に上げてある。
 */
export function PlanRow({ row }: Props) {
  const titleChange = row.changes.find((c) => c.key === 'title' && c.replaces && c.before);
  const cellChanges = row.changes.filter((c) => c.key !== 'title');

  return (
    // 見込み高さは中身（content box）の高さ。行全体のあたり 80px から p-3（24px）と下の枠線（1px）を引いた 55px
    <div className='flex flex-col gap-2 border-b border-border p-3 last:border-b-0 [content-visibility:auto] [contain-intrinsic-size:auto_55px]'>
      {titleChange ? (
        <div>
          <p className='text-xs font-medium text-muted-foreground line-through'>
            {titleChange.before}
          </p>
          <p className='text-sm font-semibold'>{row.contentTitle}</p>
        </div>
      ) : (
        <p className='text-sm font-semibold'>{row.contentTitle}</p>
      )}

      {cellChanges.length > 0 && (
        <div className='flex flex-wrap gap-1'>
          {cellChanges.map((c) => (
            <PlanCell key={c.key} change={c} />
          ))}
        </div>
      )}

      {row.skipped && (
        <p className='text-xs font-medium text-muted-foreground'>スキップ · {row.skipped}</p>
      )}
      {row.notes.map((note) => (
        <p key={note} className='text-xs text-warning'>
          {note}
        </p>
      ))}
    </div>
  );
}
