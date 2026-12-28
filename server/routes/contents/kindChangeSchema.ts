import { z } from 'zod';
import { purchaseOwnerCreateSchema } from '../../helpers/contents/purchaseOwner';
import type { KindChangeBody } from './kindChangeTypes';

/** 作者・持ち主の参照（id か名前）。KindChangeRef と同じ形 */
const refSchema = z.object({
  id: z.number().nullable().optional(),
  name: z.string().optional()
});

const platformId = z
  .number({ message: 'platformId は数値か null で指定してください' })
  .int({ message: 'platformId は整数で指定してください' })
  .nullable()
  .optional();

/** POST /contents/:id/kind のボディ。KindChangeBody（kindChangeTypes.ts）と同じ形 */
export const kindChangeSchema = z.discriminatedUnion(
  'to',
  [
    z.object({
      to: z.literal('purchase'),
      platformId,
      owner: purchaseOwnerCreateSchema
    }),
    z.object({
      to: z.literal('subscription'),
      platformId,
      author: refSchema,
      planId: z.number().int({ message: 'planId は整数で指定してください' }).nullable().optional()
    }),
    z.object({ to: z.literal('social_media'), platformId, author: refSchema })
  ],
  { message: 'to は purchase / subscription / social_media のいずれかで指定してください' }
) satisfies z.ZodType<KindChangeBody>;
