// ダイアログで人が選んだ役割のうち、対応表に「覚える」べき差分を取り出す。純関数。
//
// 覚えるのは人が確定した行だけ（チェック済み・役割あり）。対応表どおりの行は送らない。

import type { ExtractedCreator } from '../fileMetadata/types';
import { UNASSIGNED_ROLE } from '../fileMetadata/resolveCreatorRoles';
import type { RoleAliasRememberItem } from '../../services/api/inboxApi';
import type { RoleAliasChange } from './collectedTypes';

/**
 * 表記の同一視はサーバの normalizeSourceRole と同じ規則: trim + NFC、**大小は畳まない**。
 * 畳むと管理画面の表記が拡張の送った姿と食い違い、ここで畳んでサーバで畳まないと
 * 「覚えた」はずの表記が次の採録で未割当のまま出る
 */
export function normalizeSourceRole(raw: string): string {
  return raw.trim().normalize('NFC');
}

export function buildRoleAliasChanges(
  creators: readonly ExtractedCreator[],
  creatorRoles: readonly string[],
  checked: readonly boolean[]
): RoleAliasChange[] {
  // 同じ表記が複数行にあれば後勝ち（人の最後の判断を採る）
  const byKey = new Map<string, RoleAliasChange>();
  creators.forEach((creator, i) => {
    const to = creatorRoles[i] ?? UNASSIGNED_ROLE;
    if (!checked[i] || to === UNASSIGNED_ROLE) return;
    const sourceRole = normalizeSourceRole(creator.sourceRole);
    if (sourceRole === '') return;
    const from = creator.roleId ?? null;
    // 対応表どおりなら覚えることは無い。先の行が変更を出していても取り消す
    if (from === to) byKey.delete(sourceRole);
    else byKey.set(sourceRole, { sourceRole, from, to });
  });
  return [...byKey.values()];
}

/** `POST /api/role-aliases/remember` の items 形へ */
export function toRememberItems(
  changes: readonly RoleAliasChange[],
  platformId: number
): RoleAliasRememberItem[] {
  return changes.map((c) => ({ platformId, sourceRole: c.sourceRole, creatorTypeId: c.to }));
}
