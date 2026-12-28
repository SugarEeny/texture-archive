import { z } from 'zod';
import { COLLECTED_LIMITS } from '../collectedSchema';
import { checkAmountDigits } from '../currencyAmount';
import { currencyCodeField, platformTypeField, shortTextField } from '../schemaFields';
import { PLAN_DESCRIPTION_MAX_LENGTH } from '../../subscriptionPlanLimits';

/**
 * 定額支援のプラン一覧（`POST /api/inbox/plans`）の投函ボディの zod スキーマ
 * （`docs/inbox-extension.md` §18）。決済（`paymentsSchema.ts`）と同じ流儀で、全オブジェクトを
 * `.strict()` にして未知キーを 400 で弾く。
 *
 * **1 投函 = クリエイター 1 人ぶん = その人の一覧の全体。** サーバーは「この投函に無いプランは
 * 一覧から消えた」と読む（受け皿の `goneAt`）ので、部分送信を許さない。
 */

export const PLAN_LIMITS = {
  /** 1 回の投函に入れられるプランの件数。空は許さない（読み取りに失敗した空配列で全プランを廃止する事故を防ぐ） */
  plans: 50,
  /** プランの説明（trim 後の文字数） */
  description: PLAN_DESCRIPTION_MAX_LENGTH
} as const;

const planSchema = z
  .object({
    /** サイト上のプラン ID。同じ投函の中では重複不可（受け皿の鍵の一部） */
    externalId: shortTextField('plans[].externalId'),
    name: shortTextField('plans[].name'),
    /** 月額。主単位（5.00 ドルなら 5）。小数は通貨の桁数まで（無料プランは 0） */
    fee: z
      .number({ message: 'plans[].fee は数値で指定してください' })
      .min(0, { message: 'plans[].fee は0以上で指定してください' }),
    currency: currencyCodeField('plans[].currency'),
    description: z
      .string({ message: 'plans[].description は文字列で指定してください' })
      .trim()
      .max(PLAN_LIMITS.description, {
        message: `plans[].description は${PLAN_LIMITS.description}文字以内で指定してください`
      })
      .transform((v) => v.normalize('NFC'))
      .optional(),
    /** 成人向けか。分からなければ省く（null = 不明） */
    adult: z.boolean({ message: 'plans[].adult は真偽値で指定してください' }).optional(),
    /** 今この人が加入しているプランか。複数でも 400 にしない（サーバーは使い道を決めない） */
    supporting: z.boolean({ message: 'plans[].supporting は真偽値で指定してください' }).optional(),
    /**
     * バナー画像の base64（`data:` の頭は可）。形式・サイズは保存側（`validateCollectedThumbnail`）が
     * 判定し、ここは長さの粗い関門だけ（採録の `thumbnail` と同じ上限）
     */
    image: z
      .string({ message: 'plans[].image は base64 文字列で指定してください' })
      .max(COLLECTED_LIMITS.thumbnailBase64, { message: 'plans[].image が大きすぎます' })
      .optional()
  })
  .strict()
  .superRefine((p, ctx) => checkAmountDigits(ctx, 'plans[].fee', p.fee, p.currency, ['fee']));

/** 対象のクリエイター（サイト上の ID と表示名）。決済の `payee` と同じ ID を指す */
const creatorSchema = z
  .object({
    externalId: shortTextField('creator.externalId'),
    name: shortTextField('creator.name')
  })
  .strict();

export const plansEnvelopeSchema = z
  .object({
    /** Platform マスタの name と突き合わせる（採録・決済と同じ） */
    platform: shortTextField('platform'),
    platformType: platformTypeField(),
    creator: creatorSchema,
    plans: z
      .array(planSchema, { message: 'plans は配列で指定してください' })
      .min(1, { message: 'plans は1件以上で指定してください' })
      .max(PLAN_LIMITS.plans, { message: `plans は${PLAN_LIMITS.plans}件以内で指定してください` })
  })
  .strict()
  .superRefine((value, ctx) => {
    // 正規化（trim + NFC）後の externalId で重複を見る。同じ鍵を 1 回の投函で 2 度書くと後勝ちが曖昧になる
    const seen = new Set<string>();
    value.plans.forEach((p, i) => {
      if (!seen.has(p.externalId)) {
        seen.add(p.externalId);
        return;
      }
      ctx.addIssue({
        code: 'custom',
        path: ['plans', i, 'externalId'],
        message: `plans[${i}].externalId が重複しています: ${p.externalId}`
      });
    });
  });

export type PlansEnvelope = z.infer<typeof plansEnvelopeSchema>;
export type PlanInput = PlansEnvelope['plans'][number];
