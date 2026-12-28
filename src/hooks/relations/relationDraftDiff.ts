import { toRelationInput, type RelationDraft } from './relationDrafts';
import { relationRoleLabel } from '../../utils/contentRelationDisplay';
import type { RelationChanges } from '../../../server/helpers/contentRelations/relationSchema';
import type { RelationPatch, RelationValue } from '../../types/contentRelation';
import type { ContentDiff } from '../useContentDiff';

/** 変更確認に出す 1 行 */
export interface RelationDiffRow {
  kind: 'added' | 'updated' | 'removed';
  text: string;
}

/** 変わった項目だけ（送らなかった項目はサーバが変えない） */
function patchBetween(before: RelationValue, after: RelationValue): RelationPatch {
  const patch: RelationPatch = {};
  if (after.role !== before.role) patch.role = after.role;
  if (after.note !== before.note) patch.note = after.note;
  // 相手を変えられるのは未所持の行だけ
  if (!before.external) return patch;
  if (after.work) return { ...patch, partnerContentId: after.work.id };
  const { title, url } = after.external;
  if (title !== before.external.title) patch.externalTitle = title;
  if (url !== before.external.url) patch.externalUrl = url;
  return patch;
}

/** 保存済み（initial）と下書き（items）を id で突き合わせる */
function compare(initial: RelationDraft[], items: RelationDraft[]) {
  const before = new Map(initial.map((d) => [d.id, d]));
  const kept = new Set(items.map((d) => d.id));
  return {
    added: items.filter((d) => d.id === null),
    updated: items.flatMap((d) => {
      const original = d.id === null ? undefined : before.get(d.id);
      if (!original) return [];
      const patch = patchBetween(original.value, d.value);
      return Object.keys(patch).length > 0
        ? [{ id: original.id!, patch, before: original.value, after: d.value }]
        : [];
    }),
    removed: initial.filter((d) => !kept.has(d.id))
  };
}

/** 差分が無ければ undefined（本文に relationChanges を載せない） */
export function buildRelationChanges(
  initial: RelationDraft[],
  items: RelationDraft[]
): RelationChanges | undefined {
  const { added, updated, removed } = compare(initial, items);
  const changes: RelationChanges = {
    ...(added.length > 0 && { add: added.map((d) => toRelationInput(d.value)) }),
    ...(updated.length > 0 && { update: updated.map(({ id, patch }) => ({ id, ...patch })) }),
    ...(removed.length > 0 && { remove: removed.map((d) => d.id!) })
  };
  return Object.keys(changes).length > 0 ? changes : undefined;
}

const describe = ({ role, work, external }: RelationValue) =>
  `${relationRoleLabel(role)}「${work ? work.title : external.title}」`;

function updatedText(before: RelationValue, after: RelationValue): string {
  const from = describe(before);
  const to = describe(after);
  const noteChanged = before.note !== after.note ? '（メモを変更）' : '';
  if (from !== to) return `${from} → ${to}${noteChanged}`;
  // 文に出ない違い（URL だけ）も黙らせない
  return `${to}${noteChanged || '（URL を変更）'}`;
}

export function buildRelationDiffRows(
  initial: RelationDraft[],
  items: RelationDraft[]
): RelationDiffRow[] {
  const { added, updated, removed } = compare(initial, items);
  return [
    ...added.map((d): RelationDiffRow => ({ kind: 'added', text: describe(d.value) })),
    ...updated.map((u): RelationDiffRow => ({
      kind: 'updated',
      text: updatedText(u.before, u.after)
    })),
    ...removed.map((d): RelationDiffRow => ({ kind: 'removed', text: describe(d.value) }))
  ];
}

/** 作品の差分に関連付けの差分を足す。更新ボタンの有効・未保存ガード・確認モーダルに効く */
export function withRelationDiff(
  diff: ContentDiff,
  drafts: { initial: RelationDraft[]; items: RelationDraft[] }
): ContentDiff {
  const relationRows = buildRelationDiffRows(drafts.initial, drafts.items);
  return { ...diff, hasAnyChanges: diff.hasAnyChanges || relationRows.length > 0, relationRows };
}
