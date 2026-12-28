import type { DraftChangeSummary } from '../../../utils/articleDrafts/articleDraftSummary';
import { ConfirmLabelRow } from './ConfirmFieldTable';

const KINDS = [
  ['added', '追加'],
  ['updated', '更新'],
  ['removed', '削除']
] as const;

/** 記事の追加 / 更新 / 削除（見出しだけ）と、本体の本文保存。0 件の種類は出さない */
export function ConfirmArticleRows({ changes }: { changes: DraftChangeSummary }) {
  return (
    <>
      {KINDS.filter(([k]) => changes[k].length > 0).map(([k, label]) => (
        <ConfirmLabelRow key={k} label={`${label}（${changes[k].length}）`}>
          {changes[k].join('、')}
        </ConfirmLabelRow>
      ))}
      {changes.mainBody && <ConfirmLabelRow label='本体'>記事の本文を保存</ConfirmLabelRow>}
    </>
  );
}
