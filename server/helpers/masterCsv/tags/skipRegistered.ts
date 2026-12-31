import type { MasterCsvSkippedRow } from '../dto';
import type { TagDraft } from './parseTagRow';
import type { TagSnapshot, TagSnapshotRow } from './snapshot';

/** 区切りは NUL（`validateTagBatch.ts` と同じ流儀） */
const SEP = '\u0000';

function keyOf(tag: { title: string; primaryParentId: number | null }): string {
  return `${tag.title}${SEP}${tag.primaryParentId ?? 'null'}`;
}

/**
 * 新規の行（id が空）のうち、登録済みのタグと同じものを取り分ける。
 *
 * 「同じ」は、名前と主たる親が同じタグがあるか、その名前がどれかのタグの別名になっているとき
 * （どちらも、作品の保存で同じ名前を入れたらそのタグに解決される）。
 *
 * 相手は **今の DB にあり、CSV を適用した後もそのまま**のものに限る。改名で空く名前は新規の行が
 * 名乗れるようにし、改名で現れる名前との重複は、どちらが意図か決められないので検証に任せて止める。
 */
export function skipRegisteredTags(
  snapshot: TagSnapshot,
  drafts: readonly TagDraft[]
): { kept: TagDraft[]; skipped: MasterCsvSkippedRow[] } {
  const editedById = new Map(drafts.filter((d) => d.id !== null).map((d) => [d.id, d]));
  const byKey = new Map<string, TagSnapshotRow>();
  const byAlias = new Map<string, TagSnapshotRow>();
  for (const row of snapshot.rows) {
    const edited = editedById.get(row.id);
    const key = keyOf(row);
    if ((!edited || keyOf(edited) === key) && !byKey.has(key)) byKey.set(key, row);
    for (const alias of row.aliases) {
      if ((!edited || edited.aliases.includes(alias)) && !byAlias.has(alias)) {
        byAlias.set(alias, row);
      }
    }
  }

  const kept: TagDraft[] = [];
  const skipped: MasterCsvSkippedRow[] = [];
  for (const draft of drafts) {
    const same = draft.id === null ? byKey.get(keyOf(draft)) : undefined;
    const existing = draft.id === null ? (same ?? byAlias.get(draft.title)) : undefined;
    if (!existing) {
      kept.push(draft);
      continue;
    }
    skipped.push({
      line: draft.line,
      label: draft.title,
      reason: same ? 'same' : 'alias',
      existing: { id: existing.id, name: existing.title }
    });
  }
  return { kept, skipped };
}
