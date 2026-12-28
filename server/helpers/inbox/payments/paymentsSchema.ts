import { z } from 'zod';
import { checkAmountDigits } from '../currencyAmount';
import { currencyCodeField, platformTypeField, shortTextField } from '../schemaFields';

/**
 * 定額支援の決済履歴（`POST /api/inbox/payments`）の投函ボディの zod スキーマ
 * （`docs/inbox-extension.md` §16-1）。採録の封筒（`collectedSchema.ts`）と同じ流儀で、
 * 全オブジェクトを `.strict()` にして未知キーを 400 で弾く。
 *
 * ## 決済は 1 件ずつそのまま受ける
 * 拡張は決済を期間にせず 1 件ずつ送る。期間への畳み込み・カレンダー日への丸め（`toPaidDay`）は
 * サーバー側の仕事で、この段は「形が合っているか」だけを見る。
 */

/**
 * 各項目の上限値。テストからも参照して、値と検証の二重管理を避ける。
 *
 * ## extra の上限の根拠（本文 3 MiB に 1,000 件が収まるように）
 * 1 件あたりの予算は 3 MiB / 1,000 件 ≒ 3.1 KB。固定欄は paymentId 200 + payee 200 + 200 +
 * 日時・額・通貨・キー名・括弧で約 100 ≒ 700 文字。extra は 1 件につき**全体で 800 文字**
 * （`JSON.stringify` 後）に絞る。合計 ≒ 1.5 KB なので ASCII ではほぼ半分に収まる。
 * 日本語だけの最悪値（1 文字 3 バイト）は予算を超えうるが、その場合はボディの上限（3 MiB）で
 * 413 になるだけで、DB には届かない。キー 20 個・値 200 文字は個々の上限で、合計の上限と合わせて効く
 */
export const PAYMENT_LIMITS = {
  /** 1 回の投函に入れられる決済の件数 */
  payments: 1000,
  /** extra のキー数 */
  extraKeys: 20,
  /** extra のキー名の長さ */
  extraKeyLength: 40,
  /** extra の値（文字列）の長さ */
  extraValue: 200,
  /** extra 全体（JSON.stringify 後）の長さ */
  extraTotal: 800
} as const;

/** サイト固有の項目（支払方法など）。値は文字列 / 数値だけ。意味は解釈せず素通しで持つ */
const extraSchema = z
  .record(
    z.string().min(1).max(PAYMENT_LIMITS.extraKeyLength),
    z.union([z.string().max(PAYMENT_LIMITS.extraValue), z.number()], {
      message: 'extra の値は文字列 / 数値のいずれかで指定してください'
    }),
    { message: 'extra はキーと値のオブジェクトで指定してください' }
  )
  .refine((v) => Object.keys(v).length <= PAYMENT_LIMITS.extraKeys, {
    message: `extra のキーは${PAYMENT_LIMITS.extraKeys}個以内で指定してください`
  })
  .refine((v) => JSON.stringify(v).length <= PAYMENT_LIMITS.extraTotal, {
    message: `extra は全体で${PAYMENT_LIMITS.extraTotal}文字以内で指定してください`
  });

/** 支払先（クリエイター側の外部 ID と表示名）。Creator への対応は後段の人の確認で覚える */
const payeeSchema = z
  .object({
    externalId: shortTextField('payee.externalId'),
    name: shortTextField('payee.name')
  })
  .strict();

const paymentSchema = z
  .object({
    /** 冪等の鍵（platform との組）。同じ投函の中では重複不可 */
    paymentId: shortTextField('payments[].paymentId'),
    /**
     * 決済日時。**オフセット必須**（`Z` か `+09:00`）。決済日は送られたオフセットでの日付
     * （`toPaidDay`）なので、無しを許すとサーバーの地域依存になる（collectedAt と同じ理由）
     */
    paidAt: z.iso.datetime({
      offset: true,
      message: 'payments[].paidAt は ISO 8601 の日時（タイムゾーン付き）で指定してください'
    }),
    /** 支払った額。主単位（5.00 ドルなら 5）。小数は通貨の桁数まで（返金・マイナスは今は受けない） */
    amount: z
      .number({ message: 'payments[].amount は数値で指定してください' })
      .min(0, { message: 'payments[].amount は0以上で指定してください' }),
    currency: currencyCodeField('payments[].currency'),
    payee: payeeSchema,
    extra: extraSchema.optional()
  })
  .strict()
  .superRefine((p, ctx) =>
    checkAmountDigits(ctx, 'payments[].amount', p.amount, p.currency, ['amount'])
  );

/** 投函ボディ。`payments` は 0〜1,000 件（空の配列は許す） */
export const paymentsEnvelopeSchema = z
  .object({
    /** Platform マスタの name と突き合わせる（採録と同じ） */
    platform: shortTextField('platform'),
    platformType: platformTypeField(),
    payments: z
      .array(paymentSchema, { message: 'payments は配列で指定してください' })
      .max(PAYMENT_LIMITS.payments, {
        message: `payments は${PAYMENT_LIMITS.payments}件以内で指定してください`
      })
  })
  .strict()
  .superRefine((value, ctx) => {
    // 正規化（trim + NFC）後の paymentId で重複を見る。同じ鍵を 1 回の投函で 2 度書くと後勝ちが曖昧になる
    const seen = new Set<string>();
    value.payments.forEach((p, i) => {
      if (!seen.has(p.paymentId)) {
        seen.add(p.paymentId);
        return;
      }
      ctx.addIssue({
        code: 'custom',
        path: ['payments', i, 'paymentId'],
        message: `payments[${i}].paymentId が重複しています: ${p.paymentId}`
      });
    });
  });

export type PaymentsEnvelope = z.infer<typeof paymentsEnvelopeSchema>;

/**
 * 決済日（`YYYY-MM-DD`）。**送られた文字列の先頭 10 文字**＝そのオフセットでの日付。
 * `'2026-03-01T00:30:00+09:00'` は `'2026-03-01'`、`Z` なら UTC の日付。統計の TZ
 * （`toCalendarDay`）は使わない（決済日は「サイトで見えていた日」であって、サーバーの地域で動かさない）。
 * `paidAt` は `paymentsEnvelopeSchema` を通った（`YYYY-MM-DDT…` で始まる）値を渡す前提
 */
export function toPaidDay(paidAt: string): string {
  return paidAt.slice(0, 10);
}
