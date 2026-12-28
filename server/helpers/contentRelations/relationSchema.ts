import { z } from 'zod';
import { HttpError } from '../HttpError';
import { normalizeLinkUrl } from '../urlDomain';
import { RELATION_ROLES } from './roles';
import type { RelationInput, RelationPatch } from './types';

/**
 * 関連付けの入力の検証と正規化。書き込み API と、作品の作成 / 更新で同じ規則を使う。
 * 通った値は正規化済み（メモ・題名は trim、URL は normalizeLinkUrl）。
 */

const NOTE_MAX = 200;
const TITLE_MAX = 300;

const role = z.enum(RELATION_ROLES, { message: '関連の種類が不正です' });
const id = z.number({ message: 'id は整数で指定してください' }).int().positive();
const note = z
  .string({ message: 'メモは文字列で指定してください' })
  .trim()
  .max(NOTE_MAX, `メモは ${NOTE_MAX} 文字以内で入力してください`)
  .transform((v) => v || null)
  .nullable();
const externalTitle = z
  .string({ message: '題名は文字列で指定してください' })
  .trim()
  .min(1, '題名を入力してください')
  .max(TITLE_MAX, `題名は ${TITLE_MAX} 文字以内で入力してください`);
const externalUrl = z.string({ message: 'URL は文字列で指定してください' }).transform((v, ctx) => {
  const url = normalizeLinkUrl(v);
  if (url) return url;
  ctx.addIssue({ code: 'custom', message: 'URL は http(s) の形式で入力してください' });
  return z.NEVER;
});

const fields = {
  note: note.optional(),
  partnerContentId: id.optional(),
  externalTitle: externalTitle.optional(),
  externalUrl: externalUrl.optional()
};

const hasExternal = (v: { externalTitle?: string; externalUrl?: string }) =>
  v.externalTitle !== undefined || v.externalUrl !== undefined;

const BOTH_MESSAGE = '登録済みの作品と、題名・URL は同時に指定できません';

export const relationInputSchema = z
  .object({ role, ...fields })
  .superRefine((v, ctx) => {
    const fail = (message: string) => ctx.addIssue({ code: 'custom', message });
    if (v.partnerContentId !== undefined) {
      if (hasExternal(v)) fail(BOTH_MESSAGE);
    } else if (v.externalTitle === undefined || v.externalUrl === undefined) {
      fail('相手の作品、または題名と URL を指定してください');
    }
  })
  // 排他は上で確かめてあるので、判別ユニオンの型として扱える
  .transform((v) => v as RelationInput);

const patchShape = z.object({ role: role.optional(), ...fields });

const rejectBoth = (v: RelationPatch, ctx: z.RefinementCtx) => {
  if (v.partnerContentId !== undefined && hasExternal(v)) {
    ctx.addIssue({ code: 'custom', message: BOTH_MESSAGE });
  }
};

export const relationPatchSchema = patchShape.superRefine(rejectBoth);

export const relationChangesSchema = z.object({
  add: z.array(relationInputSchema).optional(),
  update: z.array(patchShape.extend({ id }).superRefine(rejectBoth)).optional(),
  remove: z.array(id).optional()
});

/** 作品の更新（relationChanges）でまとめて送る差分 */
export type RelationChanges = z.infer<typeof relationChangesSchema>;

/** 検証に通らなければ、最初の不備を 400 で返す */
export function parseRelationBody<T>(schema: z.ZodType<T>, body: unknown): T {
  const parsed = schema.safeParse(body ?? {});
  if (parsed.success) return parsed.data;
  throw new HttpError(400, parsed.error.issues[0]?.message ?? '関連付けの入力に不備があります');
}
