import { z } from 'zod';
import { ARTICLE_BODY_MAX } from '../../helpers/contentArticle/articleLimits';
import { purchaseOwnerUpdateSchema } from '../../helpers/contents/purchaseOwner';

/**
 * 作品の紹介文（Content.description）。更新・作成で共有する。
 * 上限は記事本文と同じ値を見る（紹介文はもともと記事の一種だったため）。
 * 空文字を null に畳む正規化は `normalizeDescription` が書き込み側で行う（transform を
 * スキーマに入れると推論型でキーが必須になり、`ContentUpdateBody` を使う側が壊れる）。
 */
export const descriptionField = z.string().max(ARTICLE_BODY_MAX).nullable().optional();

/** 空（空白のみ含む）は null、未指定は undefined（変更なし）のまま返す */
export function normalizeDescription(v: string | null | undefined): string | null | undefined {
  if (v === undefined) return undefined;
  return v && v.trim() ? v : null;
}

const creatorInput = z.object({
  id: z.number().nullable().optional(),
  name: z.string().optional(),
  roleId: z.string().optional()
});

const tagInput = z.object({
  id: z.number().nullable().optional(),
  name: z.string().optional()
});

const variantUpdate = z.object({
  id: z.number(),
  contentTypeId: z.string().nullable().optional(),
  maturityRatingId: z.string().nullable().optional(),
  score: z.number().nullable().optional(),
  creators: z.array(creatorInput).optional(),
  tags: z.array(tagInput).optional()
});

export const contentUpdateSchema = z.object({
  title: z.string().optional(),
  score: z.number().nullable().optional(),
  volNumber: z.number().nullable().optional(),
  seriesId: z.number().nullable().optional(),
  seriesName: z.string().nullable().optional(),
  contentTypeId: z.string().nullable().optional(),
  maturityRatingId: z.string().nullable().optional(),
  releaseDate: z.string().nullable().optional(),
  /** 世に出た瞬間（オフセット付きの ISO 8601）。日付と組の規則は helpers/contents/releaseColumns.ts */
  releasedAt: z.string().nullable().optional(),
  thumbnailPath: z.string().nullable().optional(),
  platformId: z.number().nullable().optional(),
  externalId: z.string().nullable().optional(),
  url: z.string().nullable().optional(),
  label: z.string().nullable().optional(),
  /** 紹介文。空文字は null に畳む */
  description: descriptionField,
  /** 作品としての綴じ方向。null は「未設定へ戻す」（キー省略は「変更しない」と区別する）。
   *  ttb は読み方であって本の綴じ方ではないので語彙に含めない */
  readingDirection: z.enum(['rtl', 'ltr']).nullable().optional(),
  variantLabels: z.array(z.object({ id: z.number(), label: z.string().nullable() })).optional(),
  variantUpdates: z.array(variantUpdate).optional(),
  /** サークル（publisher）と作者（author）は片方だけ。両方は 400（purchaseOwner.ts） */
  purchase: purchaseOwnerUpdateSchema.optional(),
  subscription: z
    .object({
      authorId: z.number().optional(),
      authorName: z.string().optional(),
      /** プランの付け替え。null は「プランを外す」（キー省略は「変更しない」と区別する） */
      planId: z.number().nullable().optional()
    })
    .optional(),
  socialMedia: z
    .object({
      authorId: z.number().optional(),
      authorName: z.string().optional()
    })
    .optional(),
  creators: z.array(creatorInput).optional(),
  /**
   * **`'overwrite'` しか無い。** 以前は `'append'` も受けていたが、書き込み側
   * （`applyContentUpdate`）は overwrite しか実装しておらず、`'append'` を送ると
   * **黙って何も起きなかった**（値が消えたようにしか見えない）。受けない方に倒して 400 にする。
   * 追加のマージが要る呼び出し（採録の取り込み）は、既存 + 追加を**組み立ててから** overwrite で送る
   * （規則は `src/utils/fileMetadata/applyMetadataImport.ts` の 1 か所に置く）
   */
  creatorMode: z.enum(['overwrite']).optional(),
  tags: z.array(tagInput).optional(),
  /** creatorMode と同じ理由で `'overwrite'` のみ */
  tagMode: z.enum(['overwrite']).optional()
});

export type ContentUpdateBody = z.infer<typeof contentUpdateSchema>;
