import { z } from 'zod';
import { HttpError } from '../helpers/HttpError';

/**
 * クリエイター・出版社（サークル）・シリーズの統合 API の入力スキーマ。
 * `remapDto.ts`（タグの統合・分割）と同じ作法（zod + `.strict()` で未知キーを拒む）。
 *
 * `fromId === toId`（自分自身との統合）は id の実在確認と合わせて `previewMerge` 側で
 * 判定する（400 だが `HttpError` は id を引いた後でないと分からないため、ここでは
 * 「形」だけを見る）。
 */
export const entityMergeBodySchema = z
  .object({
    fromId: z.number().int().positive(),
    toId: z.number().int().positive(),
    keepName: z.enum(['to', 'from'])
  })
  .strict();

export type EntityMergeBody = z.infer<typeof entityMergeBodySchema>;

export function parseEntityMergeBody(raw: unknown): EntityMergeBody {
  const parsed = entityMergeBodySchema.safeParse(raw);
  if (!parsed.success) {
    throw new HttpError(400, '統合の入力値が不正です', { issues: parsed.error.issues });
  }
  return parsed.data;
}
