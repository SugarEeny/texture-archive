import path from 'path';
import { arrangeWork, type WorkRole } from './arrangeWork';
import type { ImportUnitKind } from './groupImportUnits';
import type { ImportMatch } from './matchImportUnits';
import type { PageRange } from './pageRanges';

/** 取り込みに入っていない件の状態。走査・照合で書き換えてよいのはこれだけ */
export const EDITABLE_STATES = ['idle', 'failed'];

/** まとめ方を決めるのに要る、件の中身 */
export interface ArrangeableUnit {
  sourcePath: string;
  unitKey: string;
  fileCount: number;
  totalBytes: number;
  /** ファイルの構成の指紋。前に見たときから変わったかを比べる */
  manifestHash: string;
  variantLabel: string | null;
  pageRanges: PageRange[] | null;
  /** 中身が同じ、ほかの件の `importUnitKey` */
  sameAs: string | null;
}

/** 保存してある件の、決定とまとめ方 */
export interface ArrangedRow {
  id: number;
  state: string;
  contentId: number | null;
  leadId: number | null;
  role: string | null;
  manifestHash: string;
  decision: string;
  decidedByUser: boolean;
  targetContentId: number | null;
  targetCollectedId: number | null;
}

export interface Placement {
  /** 前のまとめ方と決定を、そのまま残す */
  isKept: boolean;
  /** まとめた先の本体（渡した配列の位置）。本体と、1 件だけの作品は null */
  leadIndex: number | null;
  role: Exclude<WorkRole, 'main'> | null;
  variantLabel: string | null;
  reviewReason: string | null;
  /** ほかの件をまとめた本体か */
  isLead: boolean;
  /** 確認なしで、最初から取り込みの対象にしてよい */
  isAutoTarget: boolean;
  /** 前に人が対象から外していた。次のやり直しでも、対象に戻さない */
  isDeclined: boolean;
  /** 前の確定を取り消して、確認に戻す */
  isReset: boolean;
}

const TITLE_ONLY_REASON = '題名だけで一致したものが含まれています';
const EXCLUDED_REASON = '前に、取り込まないことにしたファイルが含まれています';
const CHANGED_REASON = '確定した後に、ファイルの構成が変わりました';
const SHARED_REASON = '同じ作品に入るファイルが、ほかにもあります（取り込みの途中か、確定済み）';

export function importUnitKey(unit: { sourcePath: string; unitKey: string }): string {
  return `${unit.sourcePath}\0${unit.unitKey}`;
}

/** `importUnitKey` のうち、場所の部分 */
export const pathOfUnitKey = (key: string): string => key.split('\0')[0];

function alone(match: ImportMatch): Placement {
  return {
    isKept: false,
    leadIndex: null,
    role: null,
    variantLabel: null,
    reviewReason: match.reviewReason,
    isLead: false,
    isAutoTarget: match.kind === 'id' && match.reviewReason === null,
    isDeclined: false,
    isReset: false
  };
}

const rootIdOf = (row: ArrangedRow) => row.leadId ?? row.id;

/** 前にまとめた作品 */
interface PreviousWork {
  /** 前の本体。今は見つからないこともある */
  lead: ArrangedRow | null;
  /** 今もある件の位置 */
  indexes: number[];
  /** 前の件数 */
  size: number;
}

function groupRows(
  rows: readonly (ArrangedRow | undefined)[],
  vanished: readonly ArrangedRow[]
): Map<number, PreviousWork> {
  const works = new Map<number, PreviousWork>();
  const add = (row: ArrangedRow): PreviousWork => {
    const work = works.get(rootIdOf(row)) ?? { lead: null, indexes: [], size: 0 };
    if (row.leadId === null) work.lead = row;
    work.size += 1;
    works.set(rootIdOf(row), work);
    return work;
  };
  rows.forEach((row, i) => {
    if (row) add(row).indexes.push(i);
  });
  vanished.forEach(add);
  return works;
}

const isStartedRow = (row: ArrangedRow | undefined) =>
  row !== undefined && (!EDITABLE_STATES.includes(row.state) || row.contentId !== null);

function isSameTarget(row: ArrangedRow, match: ImportMatch): boolean {
  return (
    match.target !== null &&
    row.targetContentId === match.target.contentId &&
    row.targetCollectedId === match.target.collectedId
  );
}

/** 照合をやり直しても、まとめ直してはいけない作品か */
function isPinned(
  work: PreviousWork,
  rows: readonly (ArrangedRow | undefined)[],
  matches: readonly ImportMatch[]
): boolean {
  if (work.indexes.some((i) => isStartedRow(rows[i]))) return true;
  const { lead } = work;
  if (!lead?.decidedByUser) return false;
  if (lead.decision === 'new' || (lead.decision === 'skip' && work.indexes.length === 1)) {
    return true;
  }
  // 人が別の相手を選んだ
  return lead.decision === 'target' && !work.indexes.some((i) => isSameTarget(lead, matches[i]));
}

/** 取り込みの途中か、人が確定した作品の相手。ここへ別の件を黙って加えない */
function targetKeysOf(work: PreviousWork, matches: readonly ImportMatch[]): string[] {
  const { lead } = work;
  if (lead === null || lead.state === 'done' || lead.decision === 'skip') return [];
  const own = matches[work.indexes[0]]?.target;
  return [
    ...targetKeys({ contentId: lead.targetContentId, collectedId: lead.targetCollectedId }),
    ...(own ? targetKeys(own) : [])
  ];
}

function targetKeys(ref: { contentId: number | null; collectedId: number | null }): string[] {
  return [
    ...(ref.contentId === null ? [] : [`content:${ref.contentId}`]),
    ...(ref.collectedId === null ? [] : [`collected:${ref.collectedId}`])
  ];
}

/** 前に人が決めたことのために、自動では対象にできない理由。無ければ null */
type HistoryReasonOf = (indexes: readonly number[]) => string | null;

function folderOf(unit: ArrangeableUnit, unitKind: ImportUnitKind): string {
  return unitKind === 'file' ? path.posix.dirname(unit.sourcePath) : unit.sourcePath;
}

function placeGroup(
  indexes: readonly number[],
  units: readonly ArrangeableUnit[],
  matches: readonly ImportMatch[],
  rows: readonly (ArrangedRow | undefined)[],
  unitKind: ImportUnitKind,
  historyReasonOf: HistoryReasonOf
): Map<number, Placement> {
  const { roles, reviewReason } = arrangeWork(
    indexes.map((i) => ({
      ...units[i],
      key: importUnitKey(units[i]),
      folder: folderOf(units[i], unitKind)
    }))
  );
  const active = indexes.filter((_, n) => roles[n].role !== 'same');
  const leadIndex = indexes[roles.findIndex(({ role }) => role === 'main')];
  const ownReason = active.map((i) => matches[i].reviewReason).find((reason) => reason !== null);
  const isMixed = matches[leadIndex].kind === 'id' && active.some((i) => matches[i].kind !== 'id');
  const history = historyReasonOf(indexes);
  // ID と題名が混ざるものは取り違えやすいので、まとめての確定に入れない理由の方を出す
  const reason =
    ownReason ??
    (isMixed ? TITLE_ONLY_REASON : null) ??
    // 構成が変わっただけなら、バリアントの案としてまとめて確定できる方の理由を出す
    (history === CHANGED_REASON ? (reviewReason ?? history) : (history ?? reviewReason));
  // 人が対象から外したものを、仲間が増えたからといって黙って対象に戻さない
  const isDeclined =
    reason === EXCLUDED_REASON ||
    reason === CHANGED_REASON ||
    indexes.some((i) => rows[i]?.decidedByUser && rows[i].decision !== 'target');

  return new Map(
    indexes.map((i, n): [number, Placement] => {
      const { role, label } = roles[n];
      if (role !== 'main') {
        const base = { ...alone(matches[i]), reviewReason: null, isAutoTarget: false };
        return [i, { ...base, leadIndex, role, variantLabel: label }];
      }
      const isAutoTarget = matches[i].kind === 'id' && reason === null && !isDeclined;
      const base = { ...alone(matches[i]), reviewReason: reason, isDeclined };
      return [i, { ...base, isLead: true, isAutoTarget }];
    })
  );
}

/**
 * 同じ相手に当たった件を、1 作品にまとめる。並びは渡した順。
 *
 * @param vanished 前の走査にはあって、今は見つからない件
 *
 * **人が確定した作品は、顔ぶれとファイルが同じ間はまとめ直さない。** 変わったら案を作り直して
 * 確認に戻す（見ていないファイルまで、前の決定で取り込まないため）。
 */
export function arrangeMatches(
  units: readonly ArrangeableUnit[],
  matches: readonly ImportMatch[],
  rows: readonly (ArrangedRow | undefined)[],
  unitKind: ImportUnitKind,
  vanished: readonly ArrangedRow[] = []
): Placement[] {
  const placements = matches.map(alone);
  const keep = (indexes: readonly number[]) => {
    for (const i of indexes) placements[i] = { ...placements[i], isKept: true };
  };

  const works = groupRows(rows, vanished);
  const workAt = (i: number) => {
    const row = rows[i];
    return row && works.get(rootIdOf(row));
  };
  const isChanged = ({ indexes, size }: PreviousWork) =>
    indexes.length !== size || indexes.some((i) => rows[i]?.manifestHash !== units[i].manifestHash);

  const pinned = new Set<number>();
  const takenTargets = new Set<string>();
  for (const work of works.values()) {
    if (!isPinned(work, rows, matches)) continue;
    work.indexes.forEach((i) => pinned.add(i));
    targetKeysOf(work, matches).forEach((key) => takenTargets.add(key));
    // 1 件だけの作品の決定は、列を書くときに残す（理由や候補は新しくしてよい）
    if (work.size === 1) continue;
    keep(work.indexes);
    if (work.indexes.some((i) => isStartedRow(rows[i])) || !isChanged(work)) continue;
    const reset = { reviewReason: CHANGED_REASON, isAutoTarget: false, isReset: true };
    const leadAt = work.indexes.find((i) => rows[i]?.leadId === null);
    if (leadAt !== undefined) placements[leadAt] = { ...placements[leadAt], ...reset };
  }

  const historyReasonOf: HistoryReasonOf = (indexes) => {
    if (indexes.some((i) => rows[i]?.role === 'excluded')) return EXCLUDED_REASON;
    const isTaken = indexes.some((i) => {
      const { target } = matches[i];
      return target !== null && targetKeys(target).some((key) => takenTargets.has(key));
    });
    if (isTaken) return SHARED_REASON;
    const wasConfirmed = indexes.some((i) => {
      const work = workAt(i);
      return work !== undefined && work.size > 1 && work.lead?.decidedByUser === true;
    });
    return wasConfirmed ? CHANGED_REASON : null;
  };

  const byTarget = new Map<object, number[]>();
  matches.forEach(({ kind, target }, i) => {
    if (target === null || (kind !== 'id' && kind !== 'title') || pinned.has(i)) return;
    const list = byTarget.get(target);
    if (list) list.push(i);
    else byTarget.set(target, [i]);
  });

  const grouped = new Set<number>();
  for (const indexes of byTarget.values()) {
    if (indexes.length < 2) continue;
    indexes.forEach((i) => grouped.add(i));
    const work = workAt(indexes[0]);
    const isUnchanged =
      work?.lead?.decidedByUser === true &&
      !isChanged(work) &&
      work.indexes.length === indexes.length &&
      indexes.every((i) => work.indexes.includes(i));
    if (isUnchanged) keep(indexes);
    else {
      placeGroup(indexes, units, matches, rows, unitKind, historyReasonOf).forEach(
        (placement, i) => (placements[i] = placement)
      );
    }
  }

  // まとめる相手のいない件も、前の決定を引き継いで黙って対象にしない
  placements.forEach((placement, i) => {
    if (pinned.has(i) || grouped.has(i)) return;
    const reason = historyReasonOf([i]);
    if (reason === null) return;
    const isDeclined = reason !== SHARED_REASON;
    placements[i] = {
      ...placement,
      reviewReason: placement.reviewReason ?? reason,
      isAutoTarget: false,
      isDeclined,
      isReset: isDeclined
    };
  });
  return placements;
}
