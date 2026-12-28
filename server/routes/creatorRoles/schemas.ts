import { z } from 'zod';
import type { Prisma } from '../../helpers/prismaClient';
import { BUILTIN_CREATOR_TYPE_IDS } from '../../config/masterData';
import {
  CREATOR_TYPE_ID_MAX_LENGTH,
  CREATOR_TYPE_ID_PATTERN
} from '../../helpers/creatorRoles/creatorTypeGuards';
import { normalizeSourceRole } from '../../helpers/creatorRoles/normalizeSourceRole';
import { shortTextField } from '../../helpers/inbox/schemaFields';
import { COLLECTED_LIMITS } from '../../helpers/inbox/collectedSchema';

/** 役割名の長さ上限。Select の 1 行に収まる程度 */
export const CREATOR_TYPE_NAME_MAX_LENGTH = 50;

/**
 * 役割名。trim して空なら弾き、NFC へ正規化する（マスタ名の書き込み規約。tagCategories と同じ）。
 * 大小は畳まない（`CreatorType.name` の @unique と揃える）
 */
const creatorTypeNameField = z
  .string({ message: 'name は文字列で指定してください' })
  .trim()
  .min(1, { message: 'name は空にできません' })
  .max(CREATOR_TYPE_NAME_MAX_LENGTH, {
    message: `name は${CREATOR_TYPE_NAME_MAX_LENGTH}文字以内で指定してください`
  })
  .transform((v) => v.normalize('NFC'));

/** 作成。id はフォーム入力（作成後は変更不可）。未知キーは 400 */
export const createCreatorTypeSchema = z
  .object({
    id: z.string({ message: 'id は文字列で指定してください' }).regex(CREATOR_TYPE_ID_PATTERN, {
      message: `id は小文字英数字とハイフンのみ、${CREATOR_TYPE_ID_MAX_LENGTH}文字以内で指定してください`
    }),
    name: creatorTypeNameField
  })
  .strict();

/**
 * 改名。**id を含めると strict で 400** — 「作成後に id は変えられない」を
 * ハンドラの分岐ではなくスキーマで機械的に守る（id は作品割当と対応表の FK なので付け替えは別問題）
 */
export const renameCreatorTypeSchema = z.object({ name: creatorTypeNameField }).strict();

/** 割当と対応表の件数を同じクエリで数える（GET / POST / PUT が同じ DTO を返すため共有） */
export const CREATOR_TYPE_COUNT_INCLUDE = {
  _count: { select: { contentCreatorAssignment: true, roleAliases: true } }
} as const satisfies Prisma.CreatorTypeInclude;

type CreatorTypeRow = Prisma.CreatorTypeGetPayload<{ include: typeof CREATOR_TYPE_COUNT_INCLUDE }>;

export interface CreatorTypeDto {
  id: string;
  name: string;
  /** 起動時投入の役割（削除不可）。出所は BUILTIN_CREATOR_TYPE_IDS の 1 箇所 */
  builtin: boolean;
  /** 作品への割当件数（ContentCreatorAssignment） */
  usageCount: number;
  /** 採録の役割対応表からの参照件数（CreatorRoleAlias） */
  aliasCount: number;
}

export function toCreatorTypeDto(row: CreatorTypeRow): CreatorTypeDto {
  return {
    id: row.id,
    name: row.name,
    builtin: BUILTIN_CREATOR_TYPE_IDS.has(row.id),
    usageCount: row._count.contentCreatorAssignment,
    aliasCount: row._count.roleAliases
  };
}

// ============================================
// 役割対応表（CreatorRoleAlias）
// ============================================

const platformIdField = z
  .number({ message: 'platformId は数値で指定してください' })
  .int({ message: 'platformId は整数で指定してください' })
  .positive({ message: 'platformId は正の整数で指定してください' });

/**
 * サイトの見出し。採録の保存規則（`shortTextField` = trim + 空拒否 + 200 字 + NFC）を土台に
 * `normalizeSourceRole` を重ねる。前者だけでも今は同じ値になるが、鍵の規則は後者が唯一の出所なので、
 * 書き込み（ここ / rememberRoleAliases）と参照（resolveSourceRoles）が同じ関数を通る形を保つ
 */
const sourceRoleField = shortTextField('sourceRole').transform(normalizeSourceRole);

/** 存在確認はルート側（未登録は 400）。形式の検査は空でないことだけ */
const creatorTypeIdField = z
  .string({ message: 'creatorTypeId は文字列で指定してください' })
  .min(1, { message: 'creatorTypeId は空にできません' });

/** 作成。未知キーは 400 */
export const roleAliasCreateSchema = z
  .object({
    platformId: platformIdField,
    sourceRole: sourceRoleField,
    creatorTypeId: creatorTypeIdField
  })
  .strict();

export type RoleAliasCreateInput = z.infer<typeof roleAliasCreateSchema>;

/**
 * 更新。**platformId は含められない**（strict で 400）— 対応表の鍵の半分なので、
 * 付け替えは「削除して作り直す」に寄せる。どちらも無い空ボディは何も変えない更新なので 400
 */
export const roleAliasUpdateSchema = z
  .object({
    sourceRole: sourceRoleField.optional(),
    creatorTypeId: creatorTypeIdField.optional()
  })
  .strict()
  .refine((v) => v.sourceRole !== undefined || v.creatorTypeId !== undefined, {
    message: 'sourceRole か creatorTypeId のどちらかを指定してください'
  });

/**
 * 「選んだ対応を覚える」の一括入力。上限は採録 payload の creators と同じ
 * `COLLECTED_LIMITS.arrayItems`（1 回の取り込みダイアログに並ぶ行数の上限と揃える）
 */
export const rememberSchema = z
  .object({
    items: z
      .array(roleAliasCreateSchema, { message: 'items は配列で指定してください' })
      .min(1, { message: 'items は 1 件以上指定してください' })
      .max(COLLECTED_LIMITS.arrayItems, {
        message: `items は${COLLECTED_LIMITS.arrayItems}件以内で指定してください`
      })
  })
  .strict();

/** platform / creatorType を名前で同梱する（管理表に id だけ出しても読めない。toCollectedDto と同じ流儀） */
export const ROLE_ALIAS_SELECT = {
  id: true,
  platformId: true,
  sourceRole: true,
  creatorTypeId: true,
  platform: { select: { name: true } },
  creatorType: { select: { name: true } }
} as const satisfies Prisma.CreatorRoleAliasSelect;

type RoleAliasRow = Prisma.CreatorRoleAliasGetPayload<{ select: typeof ROLE_ALIAS_SELECT }>;

export interface RoleAliasDto {
  id: number;
  platformId: number;
  /** Platform.name */
  platform: string;
  sourceRole: string;
  creatorTypeId: string;
  /** CreatorType.name */
  creatorType: string;
}

export function toRoleAliasDto(row: RoleAliasRow): RoleAliasDto {
  return {
    id: row.id,
    platformId: row.platformId,
    platform: row.platform.name,
    sourceRole: row.sourceRole,
    creatorTypeId: row.creatorTypeId,
    creatorType: row.creatorType.name
  };
}
