// クリエイターの届いたプラン・プロフィールの削除確認の文面を組む純関数。API 呼び出しは持たない。
//
// 決済は消さない。決済が 1 件でもあれば、人は一覧に残る（`mergeCreatorInbox` は決済の行が
// ある支払先を全て束ねる）。ただし未処理の決済が 0 件なら「未処理あり」には数えず
// （`hasPending` / `countPendingCreators`）、件数バッジからは外れる。

import type { CreatorInboxItem } from '../../services/api/inboxCreatorsApi';
import type { InboxDeleteMessage } from '../publishers/publisherDeletion';

export type CreatorDeleteInput = Pick<
  CreatorInboxItem,
  'name' | 'platform' | 'plans' | 'profile'
> & {
  payments: Pick<NonNullable<CreatorInboxItem['payments']>, 'pendingCount'> | null;
};

const WARNING =
  '拡張からまた送ると戻ってきます。そのとき、消したリンク・アイコン・カバーや差し替えたプランのバナーが入り直すことがあります。';

/** 消せるものがあるか。決済しかない人には削除ボタンを出さない */
export function canDeleteCreatorInbox(item: Pick<CreatorInboxItem, 'plans' | 'profile'>): boolean {
  return item.plans !== null || item.profile !== null;
}

function targetLabel(item: Pick<CreatorInboxItem, 'plans' | 'profile'>): string {
  if (item.plans !== null && item.profile !== null) {
    return `プラン ${item.plans.planCount} 件とプロフィール`;
  }
  return item.plans !== null ? `プラン ${item.plans.planCount} 件` : 'プロフィール';
}

export function buildCreatorDeleteMessage(item: CreatorDeleteInput): InboxDeleteMessage {
  const body = [
    `${item.name}（${item.platform}）の届いた${targetLabel(item)}を削除します。登録済みのクリエイターとプランは残ります。`
  ];
  const pending = item.payments?.pendingCount ?? 0;
  if (pending > 0) {
    body.push(
      `決済 ${pending} 件は残るため、この人は一覧に残ります。決済は「取り込まない」で片付けてください。`
    );
  }
  return {
    heading: '届いたプラン・プロフィールを削除',
    body,
    warning: [WARNING],
    confirmLabel: '削除'
  };
}

/**
 * 削除したあと、その人が一覧に残るか。決済の行がある支払先は決済が残るので残る
 * （未処理が 0 件でも残る。ただし「未処理あり」には数えない）。決済が無ければ一覧から消える
 */
export function remainsListedAfterDelete(item: Pick<CreatorDeleteInput, 'payments'>): boolean {
  return item.payments !== null;
}
