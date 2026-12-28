import type {
  ContentRelationDto,
  NextWorkDto,
  RelationValue,
  RelationWork
} from '../types/contentRelation';
import { completionTarget } from './completionDisplay';
import { relationRoleLabel } from './contentRelationDisplay';
import { isAudioContentType, isVideoContentType } from './contentTypeGroups';
import { getContentTypeLabel } from './contentTypeVisual';
import { isViewerSupported } from './variantDisplay';

/** ビューアーでそのまま開けるか。アップロード処理中はビューアー用の API が 409 を返す */
export function canOpenInViewer(
  work: Pick<RelationWork, 'contentTypeId' | 'uploadState'>
): boolean {
  return work.uploadState === null && isViewerSupported(work.contentTypeId);
}

/** 読了画面から所持の相手を開く先。開けない相手は詳細へ（詳細は履歴に積む） */
export function relatedWorkTarget(
  work: Pick<RelationWork, 'id' | 'contentTypeId' | 'uploadState'>
): { to: string; replace: boolean } {
  return canOpenInViewer(work)
    ? completionTarget(work)
    : { to: `/contents/${work.id}`, replace: false };
}

export interface NextWorkEntry {
  /** 枠の見出し */
  label: string;
  /** 題名の下の行に添える巻数（シリーズから導いたときだけ） */
  volumeLabel: string | null;
  relation: RelationValue;
}

/** 「続きの作品」を、手で付けた続きとシリーズの次の巻で同じ形にそろえる */
export function toNextWorkEntry(nextWork: NextWorkDto): NextWorkEntry {
  if (nextWork.source === 'relation') {
    return { label: '続き', volumeLabel: null, relation: nextWork.relation };
  }
  const { work } = nextWork;
  return {
    label: 'シリーズの次の巻',
    volumeLabel: work.volNumber == null ? null : `第${work.volNumber}巻`,
    relation: { role: 'sequel', note: null, work, external: null }
  };
}

export function relatedProgressLabel(
  work: Pick<RelationWork, 'progressPercent' | 'isCompleted'>
): string {
  if (work.isCompleted) return '読了';
  return work.progressPercent > 0 ? `${work.progressPercent}%` : '未読';
}

/** 続きを開くボタンの文言。動画・音声は作品詳細の「再生」に合わせる */
export function continueActionLabel(contentTypeId: string): string {
  return isVideoContentType(contentTypeId) || isAudioContentType(contentTypeId)
    ? '続きを再生'
    : '続きを読む';
}

export interface RelatedMenuEntry {
  key: string;
  /** 役割の呼び名 */
  label: string;
  /** 題名の下の 1 行 */
  detail: string;
  relation: RelationValue;
}

function menuDetail({ work, external, note }: RelationValue): string {
  if (external) return `未所持 · ${external.host}`;
  return note ?? `${getContentTypeLabel(work.contentTypeId)} · ${relatedProgressLabel(work)}`;
}

/** ビューアーの「関連作品」メニューの中身。シリーズの次の巻は関連付けに無いので先頭へ足す */
export function relatedMenuEntries(
  relations: ContentRelationDto[],
  nextWork: NextWorkDto | null
): RelatedMenuEntry[] {
  const entries = relations.map((relation) => ({
    key: `relation-${relation.id}`,
    label: relationRoleLabel(relation.role),
    detail: menuDetail(relation),
    relation
  }));
  if (nextWork?.source !== 'series') return entries;
  const next = toNextWorkEntry(nextWork);
  const series = {
    key: `series-${nextWork.work.id}`,
    label: next.label,
    detail: next.volumeLabel ?? menuDetail(next.relation),
    relation: next.relation
  };
  return [series, ...entries];
}
