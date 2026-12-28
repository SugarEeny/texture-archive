import { inverseRole, type RelationRole } from '../../server/helpers/contentRelations/roles';
import type { ContentRelationDto, NextWorkDto } from '../types/contentRelation';

const ROLE_LABELS: Record<RelationRole, string> = {
  sequel: '続き',
  prequel: '前',
  illustration: '挿絵',
  text: '本文',
  full: '完全版',
  trial: '試し読み',
  related: '関連'
};

export function relationRoleLabel(role: RelationRole): string {
  return ROLE_LABELS[role];
}

/** 追加ダイアログの確認文。role はこの作品から見た相手の役割 */
export function relationSentence(role: RelationRole, partnerTitle: string): string {
  return `この作品の「${relationRoleLabel(role)}」は「${partnerTitle}」`;
}

/** 相手側の画面での出方。未所持の相手には画面が無いので null */
export function relationReverseSentence(
  role: RelationRole,
  hasPartnerPage: boolean
): string | null {
  if (!hasPartnerPage) return null;
  return `相手の画面では、この作品が「${relationRoleLabel(inverseRole(role))}」として出ます`;
}

/** 関連タブに出す一覧。「続き」のカードに出している 1 件は二重に出さない */
export function relationsForTab(
  relations: ContentRelationDto[],
  nextWork: NextWorkDto | null
): ContentRelationDto[] {
  if (nextWork?.source !== 'relation') return relations;
  return relations.filter((r) => r.id !== nextWork.relation.id);
}

/** 外部リンクとして開いてよい URL だけを返す（javascript: などを href に渡さない） */
export function externalHref(url: string): string | null {
  return /^https?:\/\//i.test(url) ? url : null;
}
