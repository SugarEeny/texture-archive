import { z } from 'zod';
import { HttpError } from '../../helpers/HttpError';

/**
 * タグの統合・分割 API の入力スキーマ。
 * ルート本体（remap.ts）が行数の目安（250行）に収まるよう切り出している
 * （contentListsDto.ts / dashboardsDto.ts と同じ作法）。
 *
 * **一括実行は1リクエストに全写像を載せる**（写像ごとにリクエストを分けない）。理由は2つ:
 *
 * ① 写像同士が干渉する。リクエスト内の連鎖の畳み込み（A→B と B→C が同時に来たら A→C）・
 *    循環検出（A→B, B→A）・別名と「操作後も残るタグ」の名前衝突は、**全体を見ないと
 *    検証できない**。分割して送らせると、送信順で結果が変わる API になる。
 * ② undo が無い仕様なので、途中で失敗して「一部だけ統合済み」が残ると復旧手段が無い。
 *    1リクエスト = 1トランザクションにして、全部成功か全部巻き戻しかへ寄せる。
 */
export const remapOpSchema = z
  .object({
    fromTagId: z.number().int().positive(),
    toTagIds: z.array(z.number().int().positive()).min(1).max(20),
    /** 階層・親子関係の引き継ぎ先。省略時は toTagIds の先頭 */
    primaryToTagId: z.number().int().positive().optional(),
    /** 元タグ名を引き継ぎ先の別名として残すか */
    keepAlias: z.boolean().default(true),
    /** 追加で登録する別名 */
    extraAliases: z.array(z.string().min(1).max(100)).max(20).default([])
  })
  .strict();

export const remapBodySchema = z.object({ ops: z.array(remapOpSchema).min(1).max(200) }).strict();

export type RemapBody = z.infer<typeof remapBodySchema>;

/**
 * 入力を検証して返す。issues をそのまま返すのは他ルート（dashboards / settings/views）と同じ形。
 * 未知キーは `.strict()` が弾く（`dryRun: true` のような**効かないフラグ**を黙って受けないため）。
 */
export function parseRemapBody(raw: unknown): RemapBody {
  const parsed = remapBodySchema.safeParse(raw);
  if (!parsed.success) {
    throw new HttpError(400, 'タグ写像の入力値が不正です', { issues: parsed.error.issues });
  }
  return parsed.data;
}
