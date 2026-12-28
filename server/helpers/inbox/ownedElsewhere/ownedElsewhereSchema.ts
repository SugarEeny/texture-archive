import { z } from 'zod';
import { COLLECTED_LIMITS, collectedCreatorSchema } from '../collectedSchema';
import { shortTextField } from '../schemaFields';

/** 1 回の照会に載せる作品の上限。拡張の契約表でもある */
export const OWNED_ELSEWHERE_MAX_WORKS = 50;

/**
 * 「別のサイトで持っている作品の照会」の 1 件。
 * 項目名と値の制約は採録の payload / 封筒（collectedSchema.ts）と同じ定義を使う。
 * 投函できる値が照会で弾かれないようにするため。
 */
const ownedElsewhereWorkSchema = z
  .object({
    platform: shortTextField('platform').describe(
      '照会元のサイトの名前。採録の投函（platform）と同じ名前を送る'
    ),
    externalId: shortTextField('externalId').describe('サイトが発行する商品 ID'),
    title: shortTextField('title').describe('商品の題名。サイトの表記のまま送る'),
    publisher: shortTextField('publisher').optional().describe('サークル・出版社の名前'),
    publisherExternalId: shortTextField('publisherExternalId')
      .optional()
      .describe('publisher のサイト上の ID'),
    primaryCreator: shortTextField('primaryCreator').optional().describe('作品全体の代表者の名前'),
    primaryCreatorExternalId: shortTextField('primaryCreatorExternalId')
      .optional()
      .describe('primaryCreator のサイト上の ID'),
    creators: z
      .array(collectedCreatorSchema)
      .max(COLLECTED_LIMITS.arrayItems, {
        message: `creators は${COLLECTED_LIMITS.arrayItems}件以内で指定してください`
      })
      .optional()
      .describe('作者候補。name と、サイト上の役割表記 sourceRole の組')
  })
  .strict();

export const ownedElsewhereQuerySchema = z
  .object({
    works: z
      .array(ownedElsewhereWorkSchema)
      .min(1, { message: 'works は1件以上指定してください' })
      .max(OWNED_ELSEWHERE_MAX_WORKS, {
        message: `works は${OWNED_ELSEWHERE_MAX_WORKS}件以内で指定してください`
      })
      .describe('照会する作品。1〜50 件')
  })
  .strict();

export type OwnedElsewhereQuery = z.infer<typeof ownedElsewhereQuerySchema>;
export type OwnedElsewhereWork = z.infer<typeof ownedElsewhereWorkSchema>;
