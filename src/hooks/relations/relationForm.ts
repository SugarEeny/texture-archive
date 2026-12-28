import { normalizeLinkUrl, extractHostname } from '../../../server/helpers/urlDomain';
import type {
  RelationInput,
  RelationPatch,
  RelationRole,
  RelationTarget,
  RelationValue
} from '../../types/contentRelation';
import { candidateToWork, type RelationCandidate } from './relationCandidate';

/** サーバの上限と同じ値（超える入力は欄の maxLength で止める） */
export const RELATION_NOTE_MAX = 200;
export const RELATION_TITLE_MAX = 300;

export type RelationDialogMode =
  | { type: 'add'; initialRole?: RelationRole }
  | { type: 'edit'; relation: RelationValue }
  /** relation は未所持の行 */
  | { type: 'replace'; relation: RelationValue };

/**
 * 確定の結果。value は下書きの行を描くための見た目の値。
 * edit / replace の対象の id は、ダイアログを開いた側が知っている
 */
export type RelationSubmission =
  | { type: 'add'; input: RelationInput; value: RelationValue }
  | { type: 'edit' | 'replace'; patch: RelationPatch; value: RelationValue };

export interface RelationFormValues {
  role: RelationRole;
  note: string;
  source: 'library' | 'url';
  selected: RelationCandidate | null;
  title: string;
  url: string;
}

/** 入力から決まる相手。まだ確定できないなら null */
export function resolveTarget(
  mode: RelationDialogMode,
  values: RelationFormValues
): RelationTarget | null {
  if (mode.type === 'edit') {
    const { work, external } = mode.relation;
    if (work) return { work, external: null };
    const edited = externalTarget(values);
    // URL を変えていなければ、サーバが作ったホスト名をそのまま使う
    if (edited?.external.url === normalizeLinkUrl(external.url)) {
      return { work: null, external: { ...external, title: edited.external.title } };
    }
    return edited;
  }
  if (mode.type === 'replace' || values.source === 'library') {
    return values.selected ? { work: candidateToWork(values.selected), external: null } : null;
  }
  return externalTarget(values);
}

/** 入力中の題名と URL から作る未所持の相手。どちらかが欠けるか URL が不正なら null */
function externalTarget({ title, url }: RelationFormValues) {
  const trimmed = title.trim();
  const normalized = normalizeLinkUrl(url);
  if (!trimmed || !normalized) return null;
  const host = extractHostname(normalized) ?? '';
  return { work: null, external: { title: trimmed, url: normalized, host } };
}

/** 未所持の相手で変わった項目だけ（送らなかった項目はサーバが変えない） */
function externalChanges(before: RelationValue, after: RelationTarget): RelationPatch {
  if (!before.external || !after.external) return {};
  const { title, url } = after.external;
  return {
    ...(title !== before.external.title && { externalTitle: title }),
    ...(url !== before.external.url && { externalUrl: url })
  };
}

export function buildSubmission(
  mode: RelationDialogMode,
  values: RelationFormValues,
  target: RelationTarget
): RelationSubmission {
  const { role } = values;
  const note = values.note.trim() || null;
  const value: RelationValue = { role, note, ...target };

  if (mode.type === 'edit') {
    const patch = { role, note, ...externalChanges(mode.relation, target) };
    return { type: 'edit', patch, value };
  }
  if (mode.type === 'replace') {
    return { type: 'replace', patch: { role, note, partnerContentId: target.work?.id }, value };
  }
  const input: RelationInput = target.work
    ? { role, note, partnerContentId: target.work.id }
    : { role, note, externalTitle: target.external.title, externalUrl: target.external.url };
  return { type: 'add', input, value };
}
