import { z } from 'zod';
import { normalizeLinkUrl } from '../../urlDomain';
import { COLLECTED_LIMITS } from '../collectedSchema';
import { INBOX_LIMITS, platformTypeField, shortTextField } from '../schemaFields';

/**
 * クリエイターのプロフィール（`POST /api/inbox/creator-profiles`）の投函ボディの zod スキーマ
 * （`docs/inbox-extension.md` §20）。プラン一覧（`plansSchema.ts`）と同じ流儀で、封筒・creator とも
 * `.strict()` にして未知キー（例: `profileImages`）を 400 で弾く。純粋な検証だけで、画像の中身の
 * 判定（マジックバイト等）は保存側の `validateCollectedThumbnail` が行う。
 */

export const CREATOR_PROFILE_LIMITS = {
  /** 説明文（trim 後の文字数。改行は残す） */
  description: 5000,
  /** links の件数 */
  links: 30,
  /** accounts の件数 */
  accounts: 30
} as const;

const ABSOLUTE_HTTP_RE = /^https?:\/\//i;

/** 画像の base64（`data:` の頭は可）。長さの粗い関門だけで、中身は保存側が見る */
function imageField(label: string) {
  return z
    .string({ message: `${label} は base64 文字列で指定してください` })
    .max(COLLECTED_LIMITS.profileImageBase64, { message: `${label} が大きすぎます` })
    .optional();
}

/**
 * 外部リンク。`^https?://` の絶対 URL だけを受ける（`urlField` はスキーム無しに https:// を補うので使わない）。
 * 正規化（`normalizeLinkUrl`）後に重複した URL は失敗にせず、先に出た方だけ残す（順序は保つ）。
 */
const linksField = z
  .array(z.string({ message: 'creator.links は文字列の配列で指定してください' }), {
    message: 'creator.links は配列で指定してください'
  })
  .max(CREATOR_PROFILE_LIMITS.links, {
    message: `creator.links は${CREATOR_PROFILE_LIMITS.links}件以内で指定してください`
  })
  .transform((items, ctx) => {
    const seen = new Set<string>();
    const out: string[] = [];
    items.forEach((raw, i) => {
      const label = `creator.links[${i}]`;
      const trimmed = raw.trim();
      if (trimmed.length > INBOX_LIMITS.url) {
        ctx.addIssue({
          code: 'custom',
          path: [i],
          message: `${label} は${INBOX_LIMITS.url}文字以内で指定してください`
        });
        return;
      }
      const normalized = ABSOLUTE_HTTP_RE.test(trimmed) ? normalizeLinkUrl(trimmed) : null;
      if (normalized === null) {
        ctx.addIssue({
          code: 'custom',
          path: [i],
          message: `${label} は http(s) の絶対 URL で指定してください`
        });
        return;
      }
      if (seen.has(normalized)) return;
      seen.add(normalized);
      out.push(normalized);
    });
    return out;
  })
  .optional();

/**
 * 同じ人の、別のサイトのアカウント。同じサイト・ID が 2 度あれば 1 つにし、強い根拠（site）を残す。
 * 未登録のサイト名も受ける（ここではプラットフォームを仮登録しない）。
 */
const accountsField = z
  .array(
    z
      .object({
        /** Platform マスタの name。封筒の `platform` と同じ書き方 */
        platform: shortTextField('creator.accounts.platform'),
        /** そのサイトで `creator.externalId` として送る値と同じもの */
        externalId: shortTextField('creator.accounts.externalId'),
        /** site = サイト自身が示す同一 / link = プロフィールの外部リンク */
        basis: z.enum(['site', 'link'], {
          message: 'creator.accounts.basis は site か link で指定してください'
        })
      })
      .strict(),
    { message: 'creator.accounts は配列で指定してください' }
  )
  .max(CREATOR_PROFILE_LIMITS.accounts, {
    message: `creator.accounts は${CREATOR_PROFILE_LIMITS.accounts}件以内で指定してください`
  })
  .transform((items) => {
    const byKey = new Map<string, (typeof items)[number]>();
    for (const item of items) {
      const key = `${item.platform}\u0000${item.externalId}`;
      if (!byKey.has(key) || item.basis === 'site') byKey.set(key, item);
    }
    return [...byKey.values()];
  })
  .optional();

const creatorSchema = z
  .object({
    /** サイト上のクリエイター ID。受け皿の鍵（platform + externalId） */
    externalId: shortTextField('creator.externalId'),
    name: shortTextField('creator.name'),
    userId: shortTextField('creator.userId').optional(),
    description: z
      .string({ message: 'creator.description は文字列で指定してください' })
      .trim()
      .max(CREATOR_PROFILE_LIMITS.description, {
        message: `creator.description は${CREATOR_PROFILE_LIMITS.description}文字以内で指定してください`
      })
      .transform((v) => v.normalize('NFC'))
      .optional(),
    links: linksField,
    accounts: accountsField,
    adult: z.boolean({ message: 'creator.adult は真偽値で指定してください' }).optional(),
    category: shortTextField('creator.category').optional(),
    icon: imageField('creator.icon'),
    cover: imageField('creator.cover')
  })
  .strict();

export const creatorProfileEnvelopeSchema = z
  .object({
    /** Platform マスタの name と突き合わせる（採録・決済・プランと同じ） */
    platform: shortTextField('platform'),
    platformType: platformTypeField(),
    creator: creatorSchema
  })
  .strict();

export type CreatorProfileEnvelope = z.infer<typeof creatorProfileEnvelopeSchema>;
