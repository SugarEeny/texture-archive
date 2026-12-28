import { inverseRole, type RelationRole } from './roles';

/** 向きを寄せて保存する側の役割。反対側（prequel / text / trial）は読むときに導く */
const STORED_ROLES: ReadonlySet<RelationRole> = new Set(['sequel', 'illustration', 'full']);

/** 所持どうしの行のうち、向きと同一性を決める列 */
export interface OwnedRelationColumns {
  contentId: number;
  partnerContentId: number;
  role: RelationRole;
  pairKey: string;
}

/** 所持どうしの組の鍵。向きと種類に関わらず同じ値になる */
export function ownedPairKey(a: number, b: number): string {
  return `c:${Math.min(a, b)}:${Math.max(a, b)}`;
}

/** 未所持の相手との組の鍵。urlKey は relationUrlKey の戻り値 */
export function externalPairKey(contentId: number, urlKey: string): string {
  return `u:${contentId}:${urlKey}`;
}

/**
 * 所持どうしの関連付けを保存する形へ寄せる。
 *
 * どちらの作品から登録しても同じ行になる。`role` は selfId から見た相手の役割。
 * 自分自身との関連付けは作れないので、呼び出し側が先に弾くこと（ここでは例外）。
 */
export function toOwnedColumns(
  selfId: number,
  partnerId: number,
  role: RelationRole
): OwnedRelationColumns {
  if (selfId === partnerId) throw new Error('A content cannot be related to itself');
  const pairKey = ownedPairKey(selfId, partnerId);
  const keepsDirection = role === 'related' ? selfId < partnerId : STORED_ROLES.has(role);
  return keepsDirection
    ? { contentId: selfId, partnerContentId: partnerId, role, pairKey }
    : { contentId: partnerId, partnerContentId: selfId, role: inverseRole(role), pairKey };
}

/** 保存された行を selfId の側から見た「相手の id と役割」。partnerId が null なら未所持 */
export function viewRelationFrom(
  row: { contentId: number; partnerContentId: number | null; role: RelationRole },
  selfId: number
): { partnerId: number | null; role: RelationRole } {
  return row.contentId === selfId
    ? { partnerId: row.partnerContentId, role: row.role }
    : { partnerId: row.contentId, role: inverseRole(row.role) };
}
