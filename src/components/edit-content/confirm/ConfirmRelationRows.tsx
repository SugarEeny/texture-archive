import type { RelationDiffRow } from '../../../hooks/relations/relationDraftDiff';
import { ConfirmLabelRow } from './ConfirmFieldTable';

const KINDS = [
  ['added', '追加'],
  ['updated', '変更'],
  ['removed', '解除']
] as const;

/** 関連付けの追加 / 変更 / 解除。0 件の種類は出さない */
export function ConfirmRelationRows({ rows }: { rows: RelationDiffRow[] }) {
  return (
    <>
      {KINDS.map(([kind, label]) => {
        const items = rows.filter((r) => r.kind === kind);
        if (items.length === 0) return null;
        return (
          <ConfirmLabelRow key={kind} label={`${label}（${items.length}）`}>
            <ul className='flex flex-col gap-1 break-words'>
              {items.map((r, i) => (
                <li key={i}>{r.text}</li>
              ))}
            </ul>
          </ConfirmLabelRow>
        );
      })}
    </>
  );
}
