// クリエイターの取り込み（`/inbox/creators`）の 1 行の既定値（`CreatorInboxItem`）。テスト専用。
// 既定は「決済 1 件・プラン未登録 2 件・プロフィール未反映」の全部が未処理の人。
import type { CreatorInboxItem } from '../../server/helpers/inbox/creators/creatorInboxDtoTypes';

export function createMockCreatorInboxItem(over: Partial<CreatorInboxItem> = {}): CreatorInboxItem {
  return {
    platformId: 1,
    platform: 'pixivFANBOX',
    externalId: 'c-1',
    name: 'おにはり',
    lastReceivedAt: new Date(2026, 9, 9, 12).toISOString(),
    creator: null,
    match: null,
    creatorCandidates: [],
    payments: {
      pendingCount: 1,
      importedCount: 0,
      latestPaidDay: '2026-10-01',
      open: { new: 1, extend: 0, review: 0, end: 0 }
    },
    plans: {
      planCount: 3,
      unregisteredCount: 2,
      goneUnboundCount: 0,
      plans: []
    },
    profile: { id: 10, pending: true },
    ...over
  };
}
