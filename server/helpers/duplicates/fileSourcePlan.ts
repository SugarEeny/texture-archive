/**
 * 「実体を片方に寄せる」操作の業務検証。純粋関数。
 *
 * 下見と本実行の**両方が必ずここを通る**。片方だけが検証を持つと、
 * 下見では通ったのに実行で弾かれる（またはその逆）という食い違いが生まれる。
 */

export interface WorkForPlan {
  id: number;
  /** null なら finalize 前。実体がまだ置かれていない */
  path: string | null;
  /** 自分が誰かから借りているか */
  fileSourceContentId: number | null;
  parentContentId: number | null;
  /** 自分が誰かに貸しているか */
  hasBorrowers: boolean;
}

export type FileSourceRejection =
  | 'not-found'
  | 'same-content'
  | 'borrower-not-finalized'
  | 'lender-not-finalized'
  | 'lender-is-borrower'
  | 'borrower-is-lender'
  | 'variant-child'
  | 'already-linked';

export type FileSourceValidation =
  | { ok: true }
  | { ok: false; reason: FileSourceRejection; message: string };

const no = (reason: FileSourceRejection, message: string): FileSourceValidation => ({
  ok: false,
  reason,
  message,
});

/**
 * @param borrower 実体を捨てて相手を参照する側
 * @param lender 実体を残す側
 */
export function validateFileSource(
  borrower: WorkForPlan | null,
  lender: WorkForPlan | null
): FileSourceValidation {
  if (borrower === null || lender === null) return no('not-found', '作品が見つかりません');
  if (borrower.id === lender.id) return no('same-content', '同じ作品どうしは指定できません');

  if (borrower.fileSourceContentId === lender.id) {
    return no('already-linked', 'すでにこの作品の実体を参照しています');
  }
  if (borrower.path === null) {
    return no('borrower-not-finalized', 'アップロードが完了していない作品は整理できません');
  }
  if (lender.path === null) {
    return no('lender-not-finalized', '実体を残す側のアップロードが完了していません');
  }

  // 貸し借りは 1 段までにする。A→B→C を許すと、実体を辿る先が増えて
  // 「この作品を消すと何が壊れるか」が読めなくなる
  if (lender.fileSourceContentId !== null) {
    return no('lender-is-borrower', '実体を残す側が、別の作品の実体を参照しています');
  }
  if (borrower.hasBorrowers) {
    return no('borrower-is-lender', 'この作品は別の作品に実体を貸しているため整理できません');
  }

  if (borrower.parentContentId !== null || lender.parentContentId !== null) {
    return no('variant-child', 'バリアントの子は指定できません');
  }
  return { ok: true };
}
