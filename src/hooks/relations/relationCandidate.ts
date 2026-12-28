import type { Content } from '../../types/ui';
import type { RelationUrlMatch, RelationWork } from '../../types/contentRelation';
import { getAuthorLabel } from '../../utils/contentDisplay';

/** ダイアログで選べる相手の 1 件。一覧の作品と URL 一致の 2 つの出どころを揃える */
export interface RelationCandidate {
  id: number;
  title: string;
  thumbnailUrl: string | null;
  contentTypeId: string;
  platformName: string | null;
  authorName?: string;
  volNumber: number | null;
  progressPercent: number;
  isCompleted: boolean;
  urlMatched?: boolean;
}

export const candidateFromContent = (content: Content): RelationCandidate => ({
  id: content.id,
  title: content.title,
  thumbnailUrl: content.thumbnailUrl ?? null,
  contentTypeId: content.type,
  platformName: content.platformName || null,
  authorName: getAuthorLabel(content) || undefined,
  // 一覧 API は巻数を返さない
  volNumber: null,
  progressPercent: content.progressPercent ?? 0,
  isCompleted: content.isCompleted
});

export const candidateFromMatch = (match: RelationUrlMatch): RelationCandidate => ({
  ...match,
  volNumber: null,
  progressPercent: 0,
  isCompleted: false,
  urlMatched: true
});

/** 下書きの行を描くための表示用の情報。保存後はサーバの値に置き換わる */
export const candidateToWork = (candidate: RelationCandidate): RelationWork => ({
  id: candidate.id,
  title: candidate.title,
  thumbnailUrl: candidate.thumbnailUrl,
  contentTypeId: candidate.contentTypeId,
  platformName: candidate.platformName,
  volNumber: candidate.volNumber,
  progressPercent: candidate.progressPercent,
  isCompleted: candidate.isCompleted,
  uploadState: null
});

/** 選べない理由。選べるなら null。selfIds は開いている作品の家族 */
export function unavailableReason(
  id: number,
  selfIds: readonly number[],
  relatedIds: readonly number[]
): string | null {
  if (selfIds.includes(id)) return 'この作品';
  return relatedIds.includes(id) ? '関連付け済み' : null;
}
