// 採録の作品ファイル（束）を kind ごとの群で表示するための純関数。
// 一覧の行バッジ（`fileSetGroups`）・右パネルのブロック（詳細の `groups`）・取得の鍵・
// 受信ポーリングの継続判定を組む。1 群の判定規則は `collectedFileSetView.ts` が持ち、ここは
// kind ごとに呼ぶだけ（規則を重ねて持たない）

import type {
  CollectedFileSetGroup,
  CollectedFilesDetail
} from '../../../server/helpers/inbox/collectedDtoTypes';
import type { CollectedFileKind } from '../../../server/helpers/inbox/files/collectedFilesSchema';
import {
  buildFileSetPanelView,
  collectedRowFileBadge,
  type CollectedRowFileBadge,
  type FileSetPanelView
} from './collectedFileSetView';

/** 表示の順。サーバの `FILE_SET_KIND_DISPLAY_ORDER` と同じ（server の値は import しない） */
const KIND_DISPLAY_ORDER: readonly CollectedFileKind[] = [
  'images',
  'text',
  'video',
  'audio',
  'other'
];

function byDisplayOrder<T extends { kind: CollectedFileKind }>(items: readonly T[]): T[] {
  return [...items].sort(
    (a, b) => KIND_DISPLAY_ORDER.indexOf(a.kind) - KIND_DISPLAY_ORDER.indexOf(b.kind)
  );
}

export interface FileSetGroupView {
  kind: CollectedFileKind;
  view: FileSetPanelView;
}

/**
 * 右パネルのブロック列。並びは一覧の群（`summaryGroups`）の順。detail は同じ kind の群を
 * 探して渡す（未取得・その kind が無ければ summary だけの暫定表示）
 */
export function buildFileSetGroupViews(
  detail: Pick<CollectedFilesDetail, 'groups'> | null,
  summaryGroups: readonly CollectedFileSetGroup[],
  now: Date
): FileSetGroupView[] {
  return summaryGroups.map((group) => ({
    kind: group.kind,
    view: buildFileSetPanelView(
      detail?.groups.find((g) => g.kind === group.kind) ?? null,
      group,
      now
    )
  }));
}

export interface CollectedRowFileBadgeEntry {
  fileKind: CollectedFileKind;
  badge: NonNullable<CollectedRowFileBadge>;
}

/** 一覧の行バッジの配列。表示の順で、ready と受信系だけ（取り込み済みだけの kind は出さない） */
export function collectedRowFileBadges(
  groups: readonly CollectedFileSetGroup[]
): CollectedRowFileBadgeEntry[] {
  const entries: CollectedRowFileBadgeEntry[] = [];
  for (const group of byDisplayOrder(groups)) {
    const badge = collectedRowFileBadge(group);
    if (badge !== null) entries.push({ fileKind: group.kind, badge });
  }
  return entries;
}

/**
 * 詳細の取得の鍵。全群の setId と取り込み時刻を繋ぐので、どれかの束が入れ替わる・取り込まれると
 * 変わる（取り直しのきっかけ）。束が 1 つも無ければ null（取得しない）
 */
export function collectedFileSetFetchKey(
  id: number,
  groups: readonly CollectedFileSetGroup[]
): string | null {
  if (groups.length === 0) return null;
  const parts = groups.map(
    ({ kind, complete, pending }) =>
      `${kind}:${complete?.setId ?? 'x'}:${pending?.setId ?? 'x'}:${complete?.imported?.at ?? 'x'}`
  );
  return `${id}:${parts.join('|')}`;
}

/**
 * 「まだ受信中か」。ポーリング開始時に通信中だった kind が**全部**、取り寄せ直した詳細でも
 * 同じ束のまま通信中なら true。1 つでも止まる・入れ替わる・消えると false
 * （呼び出し側は一覧を取り直す）。開始時に通信中の kind が無ければ false
 */
export function isStillReceivingByKind(
  startingGroups: readonly CollectedFileSetGroup[],
  fresh: Pick<CollectedFilesDetail, 'groups'>
): boolean {
  const receiving = startingGroups.filter((g) => g.pending?.active === true);
  if (receiving.length === 0) return false;
  return receiving.every((start) => {
    const now = fresh.groups.find((g) => g.kind === start.kind)?.pending;
    return now != null && now.active && now.setId === start.pending?.setId;
  });
}

/**
 * 「作品を作る」を止める/警告する判定。通信中の束が 1 つでもあれば 'receiving'（作れない）、
 * 通信は無いが放置でない受信途中があれば 'waiting'（警告のみ）、それ以外は null
 */
export function collectedCreateBlock(
  groups: readonly CollectedFileSetGroup[]
): 'receiving' | 'waiting' | null {
  let waiting = false;
  for (const { pending } of groups) {
    if (pending === null) continue;
    if (pending.active) return 'receiving';
    if (!pending.stale) waiting = true;
  }
  return waiting ? 'waiting' : null;
}
