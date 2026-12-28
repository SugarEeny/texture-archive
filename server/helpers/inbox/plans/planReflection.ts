import { rankPlanTiers, type RankEntry } from './rankPlanTiers';

/**
 * 受け皿（CollectedPlan）の行を、そのクリエイターの SubscriptionPlan へ反映する計画を立てる純関数
 * （`docs/inbox-extension.md` §18）。DB にも時計にも触れず、**throw しない**（衝突は見送って報告する）。
 * 適用は `applyPlanReflection.ts`（unbind → updates → creates → binds の順で書く）。
 *
 * - **結ぶ**: 結ばれていない行（結んだプランの作者が別人に変わった行も）は、同じ名前（NFC 完全一致）で
 *   他の行に結ばれていないプランへ結ぶ。無ければ作る。一度も結ばれずに消えた行も廃止済みで作る
 *   （月額を持つので古い決済の候補になる）。名前が取られていて作れない行は結ばずに `conflicts` へ。
 * - **上書き**: 結んだプランの name・fee・currency をサイトに合わせる。新しい名前が同じ作者の別プランと
 *   衝突するなら名前だけ見送る（`renameSkipped`）。今回の改名で取った名前も衝突に数える。
 * - **廃止**: goneAt がある行のプランは archivedAt を入れる（既にあれば元の時刻のまま）、無ければ外す。
 * - **順位**: 結んだ現行プランだけに月額の高い順で tier を振る。廃止された結んだプラン・
 *   手で作った結ばれていないプランの tier は触らない。
 * - 値が同じなら操作を出さない（同じ入力を 2 回渡して書き込み 0）。
 */

export interface ReflectionRow {
  id: number;
  platformId: number;
  planExternalId: string;
  name: string;
  fee: number;
  currency: string;
  position: number;
  goneAt: Date | null;
  planId: number | null;
  /** null = サイトから説明が届いていない（不明。プラン側は触らない） */
  description: string | null;
}

export interface ReflectionPlan {
  id: number;
  name: string;
  fee: number | null;
  currency: string | null;
  tier: number;
  archivedAt: Date | null;
  description: string | null;
  /** このプランを結んでいる受け皿の行 id（無ければ null） */
  collectedPlanRowId: number | null;
}

export interface PlanCreateOp {
  rowId: number;
  name: string;
  fee: number;
  currency: string;
  tier: number;
  archivedAt: Date | null;
  description: string | null;
}

export interface PlanUpdateOp {
  planId: number;
  data: {
    name?: string;
    fee?: number;
    currency?: string;
    archivedAt?: Date | null;
    tier?: number;
    description?: string | null;
  };
}

export interface PlanReflection {
  /** 先に planId を null へ戻す行（結んだプランの作者が変わった行） */
  unbindRowIds: number[];
  creates: PlanCreateOp[];
  /** 既存のプランへ新しく結ぶ */
  binds: Array<{ rowId: number; planId: number }>;
  updates: PlanUpdateOp[];
  renameSkipped: Array<{ externalId: string; name: string }>;
  conflicts: Array<{ rowId: number; externalId: string; name: string }>;
  counts: { created: number; updated: number; bound: number };
}

/** 受け皿の説明文 → プランの値。空白だけは「サイトに説明が無い」として null */
function normalizeDescription(raw: string): string | null {
  const t = raw.trim();
  return t === '' ? null : t;
}

/** 反映先が決まった行。planId が null なら新しく作る */
interface Target {
  row: ReflectionRow;
  plan: ReflectionPlan | null;
  renamed: boolean;
}

export function planReflection(
  rows: readonly ReflectionRow[],
  plans: readonly ReflectionPlan[]
): PlanReflection {
  const planById = new Map(plans.map((p) => [p.id, p]));
  const sortedRows = [...rows].sort((a, b) => a.id - b.id);
  const out: PlanReflection = {
    unbindRowIds: [],
    creates: [],
    binds: [],
    updates: [],
    renameSkipped: [],
    conflicts: [],
    counts: { created: 0, updated: 0, bound: 0 }
  };

  // 名前 → 持ち主（既存プランは id、今回作るものは -rowId）。改名・作成のたびに更新し、衝突を逐次見る
  const nameOwner = new Map<string, number>(plans.map((p) => [p.name, p.id]));
  const claimed = new Set<number>(
    plans.filter((p) => p.collectedPlanRowId !== null).map((p) => p.id)
  );

  const targets: Target[] = [];
  const unbound: ReflectionRow[] = [];
  for (const row of sortedRows) {
    const plan = row.planId === null ? undefined : planById.get(row.planId);
    if (plan) targets.push({ row, plan, renamed: false });
    else unbound.push(row);
  }

  // 1. 結んだプランの改名（衝突は見送る）
  for (const t of targets) {
    const plan = t.plan as ReflectionPlan;
    if (t.row.name === plan.name) continue;
    const owner = nameOwner.get(t.row.name);
    if (owner !== undefined && owner !== plan.id) {
      out.renameSkipped.push({ externalId: t.row.planExternalId, name: t.row.name });
      continue;
    }
    if (nameOwner.get(plan.name) === plan.id) nameOwner.delete(plan.name);
    nameOwner.set(t.row.name, plan.id);
    t.renamed = true;
  }

  // 2. 結ばれていない行を結ぶ / 作る。現行の行を先に（名前の取り合いは現行が勝つ）
  unbound.sort((a, b) => Number(a.goneAt !== null) - Number(b.goneAt !== null) || a.id - b.id);
  for (const row of unbound) {
    if (row.planId !== null) out.unbindRowIds.push(row.id);
    const owner = nameOwner.get(row.name);
    if (owner === undefined) {
      nameOwner.set(row.name, -row.id);
      targets.push({ row, plan: null, renamed: false });
    } else if (owner > 0 && !claimed.has(owner)) {
      claimed.add(owner);
      targets.push({ row, plan: planById.get(owner) as ReflectionPlan, renamed: false });
      out.binds.push({ rowId: row.id, planId: owner });
    } else {
      out.conflicts.push({ rowId: row.id, externalId: row.planExternalId, name: row.name });
    }
  }

  // 3. 順位（結んだ現行プランだけ）
  const active = targets.filter((t) => t.row.goneAt === null);
  const entries: RankEntry[] = active.map(({ row }) => ({
    rowId: row.id,
    fee: row.fee,
    position: row.position,
    platformId: row.platformId
  }));
  const tiers = rankPlanTiers(entries);
  let nextArchivedTier = entries.length + 1;

  // 4. 操作を出す（既存プランの更新は 1. の改名順のまま、新規は作成として）
  for (const t of targets) {
    const { row, plan } = t;
    if (!plan) {
      const archived = row.goneAt !== null;
      out.creates.push({
        rowId: row.id,
        name: row.name,
        fee: row.fee,
        currency: row.currency,
        tier: archived ? nextArchivedTier++ : (tiers.get(row.id) as number),
        archivedAt: row.goneAt,
        description: row.description === null ? null : normalizeDescription(row.description)
      });
      continue;
    }
    const data: PlanUpdateOp['data'] = {};
    if (t.renamed) data.name = row.name;
    if (plan.fee !== row.fee) data.fee = row.fee;
    if (plan.currency !== row.currency) data.currency = row.currency;
    if (row.goneAt !== null && plan.archivedAt === null) data.archivedAt = row.goneAt;
    if (row.goneAt === null && plan.archivedAt !== null) data.archivedAt = null;
    if (row.description !== null) {
      const next = normalizeDescription(row.description);
      if (next !== plan.description) data.description = next;
    }
    const tier = tiers.get(row.id);
    if (tier !== undefined && plan.tier !== tier) data.tier = tier;
    if (Object.keys(data).length > 0) out.updates.push({ planId: plan.id, data });
  }

  out.counts = {
    created: out.creates.length,
    updated: out.updates.length,
    bound: out.binds.length
  };
  return out;
}
