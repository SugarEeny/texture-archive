import { z } from 'zod';

/**
 * 差分グループ（作品内の同じ絵の表情・服・文字違いのページの束）の GET/PUT/POST の型。
 *
 * **このファイルに zod 以外の import を足さないこと**（`pageAttributesSchema.ts` と同じ理由。
 * フロントが type-only で再 export する境界のため、DB・サーバ専用の型を混ぜない）。
 */

export const diffGroupPageRefSchema = z
  .object({
    contentId: z.number().int().positive(),
    page: z.number().int().positive()
  })
  .strict();

export type DiffGroupPageRef = z.infer<typeof diffGroupPageRefSchema>;

/** 'none' = 本体がまだ計算されていない（diffGroupVersion が null）/ 'computed' = 計算済み */
export type DiffGroupsStatus = 'none' | 'computed';

/** GET /contents/:id/diff-groups の応答。:id が子でも家族（本体 + バリアント）全体を返す */
export type DiffGroupsResponse = {
  rootContentId: number;
  status: DiffGroupsStatus;
  version: number | null;
  /** ISO 文字列。status が 'none' なら null */
  computedAt: string | null;
  /** 人が手直しした印（diffGroupsEditedAt != null） */
  edited: boolean;
  /** 閲覧者に見える家族メンバー（本体が先、子は id 昇順） */
  memberContentIds: number[];
  groups: Array<{ groupNo: number; pages: DiffGroupPageRef[] }>;
};

/**
 * 手動修正の入力。「まとめる」「外す」の2つだけ（`applyDiffGroupEdit.ts` の JSDoc参照）。
 * pages は `{contentId, page}` の集合で、家族の外/範囲外はルート側が 400 にする。
 */
export const diffGroupEditSchema = z
  .object({
    op: z.enum(['merge', 'remove']),
    pages: z.array(diffGroupPageRefSchema).min(1).max(2000)
  })
  .strict();

export type DiffGroupEditInput = z.infer<typeof diffGroupEditSchema>;

/**
 * 再計算の入力。`discardEdits: true` を明示しない限り、手動修正済みの家族は
 * 上書きしない（人の作業を黙って消さないための確認ゲート）。
 */
export const diffGroupRecomputeSchema = z
  .object({
    discardEdits: z.boolean().optional()
  })
  .strict();

export type DiffGroupRecomputeInput = z.infer<typeof diffGroupRecomputeSchema>;

/** POST recompute の応答 = GET と同じ形 + 今回の計算の要約 */
export type DiffGroupsRecomputeResponse = DiffGroupsResponse & {
  truncated: boolean;
  pageCount: number;
  candidatePairs: number;
  decodedPages: number;
};
