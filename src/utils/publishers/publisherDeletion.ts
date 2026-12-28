// パブリッシャーの届いたプロフィールの削除確認の文面を組む純関数。API 呼び出しは持たない。

import type { PublisherInboxItem } from '../../services/api/inboxPublishersApi';

/** 確認ダイアログ（`DestructiveConfirmDialog`）にそのまま渡せる文面 */
export interface InboxDeleteMessage {
  heading: string;
  body: string[];
  warning: string[] | null;
  confirmLabel: string;
}

export type PublisherDeleteTarget =
  | { kind: 'single'; item: Pick<PublisherInboxItem, 'name' | 'platform'> }
  | { kind: 'bulk'; items: Pick<PublisherInboxItem, 'remembered'>[] };

const KEEP_NOTE = '登録済みのパブリッシャーは残ります。';
const WARNING =
  '拡張からまた送ると戻ってきます。そのとき前に反映した記録が無いため、消したアイコンや読みが入り直すことがあります。';

export function buildPublisherDeleteMessage(target: PublisherDeleteTarget): InboxDeleteMessage {
  if (target.kind === 'single') {
    const { name, platform } = target.item;
    return {
      heading: 'パブリッシャーのプロフィールを削除',
      body: [`${name}（${platform}）の届いたプロフィールを削除します。`, KEEP_NOTE],
      warning: [WARNING],
      confirmLabel: '削除'
    };
  }
  const n = target.items.length;
  const confirmed = target.items.filter((i) => i.remembered !== null).length;
  const suffix = confirmed > 0 ? `（確定済み ${confirmed} 件を含みます）` : '';
  return {
    heading: `選んだ ${n} 件のプロフィールを削除`,
    body: [`選んだ ${n} 件のプロフィールを削除します${suffix}。`, KEEP_NOTE],
    warning: [WARNING],
    confirmLabel: `${n} 件を削除`
  };
}
