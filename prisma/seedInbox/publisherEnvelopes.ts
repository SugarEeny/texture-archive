import type { z } from 'zod';
import type { publisherProfileEnvelopeSchema } from '../../server/helpers/inbox/publisherProfiles/publisherProfilesSchema';
import { SEED_STORES } from './seedInboxNames';

export type PublisherProfileEnvelopeInput = z.input<typeof publisherProfileEnvelopeSchema>;

const [A, B, C, D] = SEED_STORES;

/**
 * 購入サイトのサークル / パブリッシャーのプロフィール（§21）。アイコン（`publisher.icon`）は後段が
 * `publisher.externalId` を鍵に足す。`externalId` は採録の `payload.publisherExternalId` と同じ値
 * （`pb-001` / `pb-301` は採録側でも使っている）。
 *
 * - 星空工房 / ゲームラボ東京 / サクラ出版: seed の Publisher と同名（対応の既定先に出る）
 * - ひだまり堂 / Circle Moon: seed に無い名前（その名前で作ってから確定する側）
 * - 読み: あり（カタカナ・ひらがな）/ なし
 */
export function buildPublisherEnvelopes(): PublisherProfileEnvelopeInput[] {
  return [
    {
      platform: A,
      platformType: 'purchase',
      publisher: { externalId: 'pb-001', name: '星空工房', nameReading: 'ホシゾラコウボウ' }
    },
    {
      platform: A,
      platformType: 'purchase',
      publisher: { externalId: 'pb-002', name: 'ゲームラボ東京' }
    },
    {
      platform: B,
      platformType: 'purchase',
      publisher: { externalId: 'pb-101', name: 'ひだまり堂', nameReading: 'ヒダマリドウ' }
    },
    {
      platform: C,
      platformType: 'purchase',
      publisher: { externalId: 'pb-201', name: 'Circle Moon' }
    },
    {
      platform: D,
      platformType: 'purchase',
      publisher: { externalId: 'pb-301', name: 'サクラ出版', nameReading: 'さくらしゅっぱん' }
    }
  ];
}
