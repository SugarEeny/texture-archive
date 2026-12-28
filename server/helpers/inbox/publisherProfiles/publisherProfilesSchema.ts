import { z } from 'zod';
import { COLLECTED_LIMITS } from '../collectedSchema';
import { platformTypeField, shortTextField } from '../schemaFields';

/**
 * パブリッシャー（サークル）のプロフィール（`POST /api/inbox/publisher-profiles`）の投函ボディの
 * zod スキーマ（`docs/inbox-extension.md` §21）。クリエイターのプロフィール（`creatorProfilesSchema.ts`）と
 * 同じ流儀で、封筒・publisher とも `.strict()` にして未知キー（例: `cover`）を 400 で弾く。
 * 純粋な検証だけで、画像の中身の判定（マジックバイト等）は保存側の `validateCollectedThumbnail` が行う。
 */

/** 画像の base64（`data:` の頭は可）。長さの粗い関門だけで、中身は保存側が見る */
const iconField = z
  .string({ message: 'publisher.icon は base64 文字列で指定してください' })
  .max(COLLECTED_LIMITS.profileImageBase64, { message: 'publisher.icon が大きすぎます' })
  .optional();

const publisherSchema = z
  .object({
    /** サイト上のパブリッシャー ID。受け皿の鍵（platform + externalId） */
    externalId: shortTextField('publisher.externalId'),
    /** サイトの表記のまま */
    name: shortTextField('publisher.name'),
    /** サイトの表記のまま（カタカナ・ひらがなを揃えない） */
    nameReading: shortTextField('publisher.nameReading').optional(),
    icon: iconField
  })
  .strict();

export const publisherProfileEnvelopeSchema = z
  .object({
    /** Platform マスタの name と突き合わせる（採録・決済・プラン・クリエイターのプロフィールと同じ） */
    platform: shortTextField('platform'),
    platformType: platformTypeField(),
    publisher: publisherSchema
  })
  .strict();

export type PublisherProfileEnvelope = z.infer<typeof publisherProfileEnvelopeSchema>;
