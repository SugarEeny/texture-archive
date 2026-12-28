import { z } from 'zod';
import { normalizeLinkUrl } from '../urlDomain';
import { isValidCurrencyCode } from '../priceRecordUtils';
import { PLATFORM_TYPES } from '../platformUtils';

/**
 * 投函（inbox）の封筒スキーマで共有するフィールド部品。
 *
 * 採録（商品ページの姿）と購入（買ったという事実）は別の封筒で受けるが、
 * `platform` / `externalId` のような**同じ意味の項目**は同じ規則で検証しなければならない。
 * 片方だけ NFC 正規化を忘れる / 片方だけ空文字を通すと、同じ商品が別物として並ぶ。
 * 規則を1箇所に置いて、両方の封筒がここを通る形にする。
 */

/**
 * 封筒に共通する上限値。各封筒はこれを土台に自分の項目の上限を足す
 * （`COLLECTED_LIMITS` / `COLLECTED_PURCHASE_LIMITS`）。
 */
export const INBOX_LIMITS = {
  /** タイトル・名前・ID など短いテキスト */
  shortText: 200,
  /** URL（採録元ページ / サムネイル） */
  url: 2000
} as const;

/**
 * 短いテキスト。trim して空なら弾き、NFC へ正規化する。
 *
 * 空文字を通さないのは「取れなかった」を空文字で表現させないため。取れなかった項目は
 * キーごと省いて `missing` に載せる約束にしておかないと、空タイトルの作品が黙って作られる。
 * NFC 正規化は、作者名・タグ名を既存マスタと突き合わせるため（リポジトリ全体の書き込み規約）。
 */
export function shortTextField(label: string) {
  return z
    .string({ message: `${label} は文字列で指定してください` })
    .trim()
    .min(1, { message: `${label} は空にできません` })
    .max(INBOX_LIMITS.shortText, {
      message: `${label} は${INBOX_LIMITS.shortText}文字以内で指定してください`
    })
    .transform((v) => v.normalize('NFC'));
}

/**
 * http(s) の絶対 URL。`normalizeLinkUrl` に委ねてスキームを検証し、ホスト名を小文字へ寄せる。
 *
 * `javascript:` / `data:` を弾くのが主目的（`thumbnailUrl` は `<img src>` に入る）。
 * ホスト名の正規化は、同じ商品ページを大文字小文字違いで別物と数えないため。
 */
export function urlField(label: string) {
  return z
    .string({ message: `${label} は文字列で指定してください` })
    .max(INBOX_LIMITS.url, {
      message: `${label} は${INBOX_LIMITS.url}文字以内で指定してください`
    })
    .refine((v) => normalizeLinkUrl(v) !== null, {
      message: `${label} は http(s) の URL で指定してください`
    })
    .transform((v) => normalizeLinkUrl(v) as string);
}

/**
 * 通貨コード。ISO 4217 の3文字コードのみ（記号 `¥` は不可）。小文字は大文字へ寄せる。
 * 採録の `payload.currency` / 購入の `purchase.currency` / 決済の `currency` が同じ規則で通る
 */
/**
 * エラー文の主語。API の項目名（`plans[].fee`）は「plans[].fee は」、画面の欄の名前（`月額`）は
 * 「月額は」と、日本語の項目名にだけ空白を挟まない
 */
export function subjectOf(label: string): string {
  return /[\x21-\x7e]$/.test(label) ? `${label} は` : `${label}は`;
}

export function currencyCodeField(label: string) {
  const subject = subjectOf(label);
  return z
    .string({ message: `${subject}文字列で指定してください` })
    .trim()
    .toUpperCase()
    .refine(isValidCurrencyCode, {
      message: `${subject} ISO 4217 の3文字コードで指定してください`
    });
}

/**
 * 封筒の `platformType`（任意）。サイトの種別の申告で、5 つの封筒に共通。
 * 未登録のサイトを仮登録するときの種別に使い、仮登録の行の種別が違えば申告に合わせて直す
 * （確認済みの行は変えない）。更新前の拡張を 400 にしないよう必須にはしない。
 * 値は Platform の type と同じ表（`PLATFORM_TYPES`）。
 */
export function platformTypeField() {
  return z
    .enum(PLATFORM_TYPES, {
      message: `platformType は ${PLATFORM_TYPES.join(' / ')} のいずれかで指定してください`
    })
    .describe(
      'サイトごとに固定の値。仮登録の種別に使う（purchase = 購入 / subscription = 定額支援 / social_media = SNS）'
    )
    .optional();
}
