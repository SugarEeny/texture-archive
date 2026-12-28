import type { PublisherInboxItem } from '../services/api/inboxPublishersApi';

/** テスト用の PublisherInboxItem ファクトリ（`profileId` だけ必須。残りは上書きできる） */
export function createMockPublisherInboxItem(
  over: Partial<PublisherInboxItem> & { profileId: number }
): PublisherInboxItem {
  return {
    platformId: 1,
    platform: 'Fanbox',
    externalId: `ext${over.profileId}`,
    name: `名前${over.profileId}`,
    nameReading: null,
    iconUrl: null,
    lastSeenAt: '2026-10-01T00:00:00.000Z',
    remembered: null,
    candidate: null,
    fill: null,
    fillBasis: {
      hasIcon: false,
      nameReading: null,
      reflectedPublisherId: null,
      iconRemembered: false,
      reflectedNameReading: null
    },
    ...over
  };
}
