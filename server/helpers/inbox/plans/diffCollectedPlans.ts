import type { PlanInput } from './plansSchema';

/**
 * 受け皿（CollectedPlan）の差分を決める純関数（`docs/inbox-extension.md` §18）。
 * DB にも時計にも触れない（`now` は引数）。1 投函 = そのクリエイターの一覧の全体なので、
 * 一覧に無い既存行は「消えた」と読む。
 *
 * - 「変わらない」は**列の値の比較**で決める。`updatedAt` は使わない（自分が書く行の更新時刻を
 *   変更検知に使うと、保存のたびに「変わった」に戻る）。
 * - 変わらない行も `lastSeenAt` だけは進める（`touchIds` を 1 回の updateMany で）。
 */

/** 比較にも書き込みにも使う列（lastSeenAt / goneAt / creatorName を除く） */
interface PlanColumns {
  name: string;
  fee: number;
  currency: string;
  description: string | null;
  adult: boolean | null;
  supporting: boolean;
  position: number;
}

export interface ExistingCollectedPlan extends PlanColumns {
  id: number;
  planExternalId: string;
  creatorName: string;
  goneAt: Date | null;
}

export interface PlanCreate extends PlanColumns {
  planExternalId: string;
  creatorName: string;
  lastSeenAt: Date;
  goneAt: null;
}

export interface PlanUpdate {
  id: number;
  data: PlanColumns & { creatorName: string; lastSeenAt: Date; goneAt: null };
}

export interface CollectedPlanDiff {
  creates: PlanCreate[];
  updates: PlanUpdate[];
  /** 値が同じ行の id。lastSeenAt だけを進める */
  touchIds: number[];
  /** 今回はじめて一覧から消えた行 */
  markGone: Array<{ id: number; goneAt: Date }>;
  counts: {
    created: number;
    updated: number;
    unchanged: number;
    gone: number;
    /** updated のうち、消えていたのが再び現れた行 */
    reappeared: number;
  };
}

/** 送られた値を保存する列の形へ。送られなかった任意項目は null / false（後勝ちで消す） */
function toColumns(plan: PlanInput, position: number): PlanColumns {
  return {
    name: plan.name,
    fee: plan.fee,
    currency: plan.currency,
    description: plan.description ?? null,
    adult: plan.adult ?? null,
    supporting: plan.supporting ?? false,
    position
  };
}

function sameColumns(row: ExistingCollectedPlan, next: PlanColumns): boolean {
  return (
    row.name === next.name &&
    row.fee === next.fee &&
    row.currency === next.currency &&
    row.description === next.description &&
    row.adult === next.adult &&
    row.supporting === next.supporting &&
    row.position === next.position
  );
}

export function diffCollectedPlans(
  existing: readonly ExistingCollectedPlan[],
  plans: readonly PlanInput[],
  creatorName: string,
  now: Date
): CollectedPlanDiff {
  const byExternalId = new Map(existing.map((r) => [r.planExternalId, r]));
  const seen = new Set<string>();
  const diff: CollectedPlanDiff = {
    creates: [],
    updates: [],
    touchIds: [],
    markGone: [],
    counts: { created: 0, updated: 0, unchanged: 0, gone: 0, reappeared: 0 }
  };

  plans.forEach((plan, position) => {
    seen.add(plan.externalId);
    const columns = toColumns(plan, position);
    const row = byExternalId.get(plan.externalId);
    if (!row) {
      diff.creates.push({
        planExternalId: plan.externalId,
        creatorName,
        lastSeenAt: now,
        goneAt: null,
        ...columns
      });
      diff.counts.created += 1;
      return;
    }
    if (row.goneAt === null && row.creatorName === creatorName && sameColumns(row, columns)) {
      diff.touchIds.push(row.id);
      diff.counts.unchanged += 1;
      return;
    }
    if (row.goneAt !== null) diff.counts.reappeared += 1;
    diff.updates.push({
      id: row.id,
      data: { ...columns, creatorName, lastSeenAt: now, goneAt: null }
    });
    diff.counts.updated += 1;
  });

  for (const row of existing) {
    if (seen.has(row.planExternalId) || row.goneAt !== null) continue;
    diff.markGone.push({ id: row.id, goneAt: now });
    diff.counts.gone += 1;
  }
  return diff;
}
