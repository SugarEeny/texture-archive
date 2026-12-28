import { z } from 'zod';
import type { Prisma } from '../../helpers/prismaClient';
import { COLLECTED_LIMITS } from '../../helpers/inbox/collectedSchema';
import { shortTextField } from '../../helpers/inbox/schemaFields';
import { normalizeSourceTerm } from '../../helpers/siteTerms/normalizeSourceTerm';
import { SITE_TERM_KINDS, type SiteTermKind } from '../../helpers/siteTerms/siteTermKind';

const platformIdField = z
  .number({ message: 'platformId は数値で指定してください' })
  .int({ message: 'platformId は整数で指定してください' })
  .positive({ message: 'platformId は正の整数で指定してください' });

/** `SiteTermKind` のみ許す。増える場所は `siteTermKind.ts` の `SITE_TERM_KINDS` の 1 箇所 */
const kindField = z.enum(SITE_TERM_KINDS, {
  message: `kind は ${SITE_TERM_KINDS.join(' か ')} で指定してください`
});

/**
 * サイトの用語表記。採録の保存規則（`shortTextField` = trim + 空拒否 + 200 字 + NFC）を土台に
 * `normalizeSourceTerm` を重ねる（役割対応表の `sourceRoleField` と同じ理由 —
 * 鍵の規則の出所を1本にし、書き込み・参照が同じ関数を通る形を保つ）
 */
const sourceTermField = shortTextField('sourceTerm').transform(normalizeSourceTerm);

/** 存在確認はルート側（kind ごとに寄せ先マスタが違うため）。形式の検査は空でないことだけ */
const targetIdField = z
  .string({ message: 'targetId は文字列で指定してください' })
  .min(1, { message: 'targetId は空にできません' });

/** 作成。未知キーは 400 */
export const termAliasCreateSchema = z
  .object({
    platformId: platformIdField,
    kind: kindField,
    sourceTerm: sourceTermField,
    targetId: targetIdField
  })
  .strict();

export type TermAliasCreateInput = z.infer<typeof termAliasCreateSchema>;

/**
 * 更新。**platformId と kind は含められない**（strict で 400）— 対応表の鍵の一部なので、
 * 付け替えは「削除して作り直す」に寄せる（role-aliases の platformId と同じ判断）。
 * どちらも無い空ボディは何も変えない更新なので 400
 */
export const termAliasUpdateSchema = z
  .object({
    sourceTerm: sourceTermField.optional(),
    targetId: targetIdField.optional()
  })
  .strict()
  .refine((v) => v.sourceTerm !== undefined || v.targetId !== undefined, {
    message: 'sourceTerm か targetId のどちらかを指定してください'
  });

/**
 * 「選んだ対応を覚える」の一括入力。上限は採録 payload の creators と同じ
 * `COLLECTED_LIMITS.arrayItems`（役割対応表の rememberSchema と揃える）
 */
export const rememberSchema = z
  .object({
    items: z
      .array(termAliasCreateSchema, { message: 'items は配列で指定してください' })
      .min(1, { message: 'items は 1 件以上指定してください' })
      .max(COLLECTED_LIMITS.arrayItems, {
        message: `items は${COLLECTED_LIMITS.arrayItems}件以内で指定してください`
      })
  })
  .strict();

/** platform を名前で同梱する（管理表に id だけ出しても読めない。role-aliases と同じ流儀） */
export const SITE_TERM_SELECT = {
  id: true,
  platformId: true,
  kind: true,
  sourceTerm: true,
  targetId: true,
  platform: { select: { name: true } }
} as const satisfies Prisma.SiteTermAliasSelect;

type SiteTermAliasRow = Prisma.SiteTermAliasGetPayload<{ select: typeof SITE_TERM_SELECT }>;

export interface TermAliasDto {
  id: number;
  platformId: number;
  /** Platform.name */
  platform: string;
  kind: SiteTermKind;
  sourceTerm: string;
  targetId: string;
  /**
   * 寄せ先マスタ（ContentType.name / MaturityRating.name）の表示名。kind ごとにマスタが
   * 違うため JOIN では取れず、呼び出し側が `resolveTargetNames`（termAliases.ts）で
   * まとめて引いてから渡す。**マスタから消えた targetId は null**（行は残す。画面で
   * 「参照先が無い」と分かる方が、行ごと消えるより良い）
   */
  target: string | null;
}

export function toTermAliasDto(row: SiteTermAliasRow, target: string | null): TermAliasDto {
  return {
    id: row.id,
    platformId: row.platformId,
    platform: row.platform.name,
    // kind は書き込み時に kindField（zod enum）を通った値のみが保存されるので SiteTermKind として扱える
    kind: row.kind as SiteTermKind,
    sourceTerm: row.sourceTerm,
    targetId: row.targetId,
    target
  };
}
