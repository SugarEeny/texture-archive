import { z } from 'zod';

/**
 * ページ単位の表示属性（ComicInfo.xml の <Page> 相当）の入力検証。
 *
 * `ContentPageAttribute`（schema.prisma）の 3 値をそのまま受ける。語彙は ComicInfo.xml に
 * 固定するため独自語彙を持たない（モデルコメント参照）。
 *
 * **キーの省略と `null` を区別する**（`updateSchema.ts` の `planId` と同じ流儀）:
 * - キー省略 = その値は変更しない
 * - `null` = 既定へ戻す
 *
 * **型はフロントからも type-only で再 export される**（`src/types/pageAttribute.ts`）。
 * このファイルに zod 以外の import を足さないこと（`dashboard/schema.ts` と同じ理由）。
 */

export const COMIC_PAGE_TYPES = [
  'FrontCover',
  'InnerCover',
  'Story',
  'Advertisement',
  'Editorial',
  'Letters',
  'Preview',
  'BackCover',
  'Roundup',
  'Other',
  'Deleted'
] as const;

export type ComicPageType = (typeof COMIC_PAGE_TYPES)[number];

export const pageAttributeInputSchema = z
  .object({
    type: z.enum(COMIC_PAGE_TYPES).nullable().optional(),
    doublePage: z.boolean().nullable().optional(),
    bookmark: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .transform((s) => s.normalize('NFC'))
      .nullable()
      .optional()
  })
  .strict();

export type PageAttributeInput = z.infer<typeof pageAttributeInputSchema>;

/** API が返す 1 行。page は 1 始まり */
export type PageAttribute = {
  page: number;
  type: ComicPageType | null;
  doublePage: boolean | null;
  bookmark: string | null;
};
