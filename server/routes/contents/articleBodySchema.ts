import { z } from 'zod';
import { HttpError } from '../../helpers/HttpError';
import { normalizeLinkUrl } from '../../helpers/urlDomain';
import { ARTICLE_BODY_MAX } from '../../helpers/contentArticle/articleLimits';

/**
 * 本文。前後の空白は落とさない（末尾の改行は著者の意図でありうる）が、
 * 空白だけの本文は記事として成立しないので弾く。
 * NFC 正規化は書き込み時に行う（検索・比較を NFC 側に揃えるリポジトリ規約）
 */
export const bodyField = z
  .string({ message: 'body は文字列で指定してください' })
  .max(ARTICLE_BODY_MAX, {
    message: `body は${ARTICLE_BODY_MAX.toLocaleString('en-US')}文字以内で指定してください`
  })
  .refine((v) => v.trim().length > 0, { message: 'body は必須です' })
  .transform((v) => v.normalize('NFC'));

/** 採録の ID（正の整数）。記事の保存・作成で、本文の採録の参照の書き換え元を指す */
export const collectedIdField = z
  .number({ message: 'collectedId は正の整数で指定してください' })
  .int({ message: 'collectedId は正の整数で指定してください' })
  .positive({ message: 'collectedId は正の整数で指定してください' });

/** 子の記事の出所 URL（Content.url）。空は null に寄せる */
export const urlField = z
  .string({ message: 'url は文字列で指定してください' })
  .nullable()
  .refine((v) => v === null || v.trim() === '' || normalizeLinkUrl(v) !== null, {
    message: 'url は http(s) の URL で指定してください'
  })
  .transform((v) => (v && v.trim() ? normalizeLinkUrl(v) : null));

/**
 * `.strict()` にはしない。GET のレスポンスをそのまま投げ返す read-modify-write が
 * 主用途で、`id` / `createdAt` などを毎回剥がさせるのは筋が悪いため。
 * 安全性は「Prisma の data をフィールドごとに明示で組み、parse 結果をスプレッドしない」ことで担保する。
 */
export function parseArticleBody<T>(schema: z.ZodType<T>, raw: unknown, fallback: string): T {
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues[0]?.message ?? fallback);
  }
  return parsed.data;
}
