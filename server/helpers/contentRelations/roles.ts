/**
 * 関連付けの種類（相手の役割）と、その向きの規則。
 *
 * 値はどれも「この作品から見た**相手の**役割」。`sequel` なら「相手はこの作品の続き」。
 * 画面側もこのファイルの型を import する（写さない）。
 */
export const RELATION_ROLES = [
  'sequel',
  'prequel',
  'illustration',
  'text',
  'full',
  'trial',
  'related'
] as const;

export type RelationRole = (typeof RELATION_ROLES)[number];

const INVERSE: Record<RelationRole, RelationRole> = {
  sequel: 'prequel',
  prequel: 'sequel',
  illustration: 'text',
  text: 'illustration',
  full: 'trial',
  trial: 'full',
  related: 'related'
};

/** 相手側の画面での呼び名（同じつながりを反対から見た役割） */
export function inverseRole(role: RelationRole): RelationRole {
  return INVERSE[role];
}

/** DB の文字列を役割として読む。未知の値は「関連」に落とす */
export function toRelationRole(value: string): RelationRole {
  return (RELATION_ROLES as readonly string[]).includes(value)
    ? (value as RelationRole)
    : 'related';
}

/** 一覧の並び順。RELATION_ROLES の並びがそのまま表示順になる */
export function relationRoleOrder(role: RelationRole): number {
  return RELATION_ROLES.indexOf(role);
}
