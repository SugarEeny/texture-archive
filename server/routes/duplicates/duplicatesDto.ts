import { z } from 'zod';

/**
 * 重複整理の入力スキーマ。
 *
 * **破壊的な操作なので `.strict()` を付ける。** 効かないフラグを黙って受けると、
 * 呼び出し側が「指定したつもり」で別のことが起きる。
 */
export const dismissalBodySchema = z
  .object({
    contentIdA: z.number().int().positive(),
    contentIdB: z.number().int().positive()
  })
  .strict();

export type DismissalBody = z.infer<typeof dismissalBodySchema>;

/** 小さい方を A に正規化する。順序違いで同じペアが二重に入らないようにする */
export function normalizePair(a: number, b: number): { contentIdA: number; contentIdB: number } {
  return a < b ? { contentIdA: a, contentIdB: b } : { contentIdA: b, contentIdB: a };
}

/** 実体を寄せる操作の下見 */
export const fileSourcePreviewSchema = z
  .object({
    borrowerId: z.number().int().positive(),
    lenderId: z.number().int().positive()
  })
  .strict();

/**
 * 実体を寄せる操作の本実行。
 *
 * 進捗としおりの扱いは呼び出し側が明示する。既定値を持たせないのは、
 * A の fileIndex 3 と B の fileIndex 3 が同じ中身とは限らないため
 * （DLsite 版が 1 つの cbz、FANZA 版が 3 分割 zip というケースがある）。
 * 画面で見せて選ばせた結果がそのまま届くようにする。
 */
export const fileSourceApplySchema = fileSourcePreviewSchema
  .extend({
    progress: z.enum(['transfer', 'discard']),
    bookmarks: z.enum(['transfer', 'discard'])
  })
  .strict();

/** 2 作品を 1 件にまとめる操作の下見 */
export const mergePreviewSchema = z
  .object({
    keepId: z.number().int().positive(),
    dropId: z.number().int().positive()
  })
  .strict();

/**
 * 本実行。`adopt` は項目キー → どちらを採るか。
 *
 * 指定の無い項目は「残す側の値を保つ」。知らないキーは resolveMergeUpdate が
 * 無視するので、古い画面からの指定で 400 にはしない（項目が増減しても壊れない）。
 */
export const mergeApplySchema = mergePreviewSchema
  .extend({
    adopt: z.record(z.string(), z.enum(['keep', 'drop', 'union'])).default({})
  })
  .strict();
