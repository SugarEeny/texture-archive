import { memo } from 'react';

/**
 * 要確認（複数の契約にまたがる期間）のカードの中身。自動の案は無いので、注記だけを出す。
 * 決済の一覧（契約名付き）・「取り込まない」・「サブスク契約を開く」はカードの下段（`ProposalCard`）が持つ。
 * 「単発として入れる」は無い（サーバーに対応する確定の種類が無い。計画 D2）。
 */
export const ProposalReviewBody = memo(function ProposalReviewBody() {
  return (
    <p className='text-xs text-muted-foreground'>
      複数の契約にまたがっている。サブスク契約で期間を直すと案が出直す。
    </p>
  );
});
