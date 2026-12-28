import type { PrismaClient } from '../../prismaClient';
import { payeeKey } from '../payments/payeeCreator';
import type { PlanCreatorItem } from './planDtoTypes';
import { compareCollectedPlans, toCollectedPlanDto } from './collectedPlanDto';

/**
 * 届いたプランをクリエイター（支払先）単位にまとめる（`GET /inbox/creators` が使う）。
 * 畳みは純関数 `groupPlanCreators`、読み出しは `loadPlanCreatorGroups`。
 */

/** 畳みの入力。DB の行から必要な列だけ */
export interface PlanCreatorRow {
  id: number;
  platformId: number;
  platform: { name: string };
  creatorExternalId: string;
  creatorName: string;
  name: string;
  fee: number;
  currency: string;
  description: string | null;
  adult: boolean | null;
  supporting: boolean;
  position: number;
  goneAt: Date | null;
  planId: number | null;
  lastSeenAt: Date;
  imagePath: string | null;
  imageHash: string | null;
}

export type PlanCreatorGroup = Omit<PlanCreatorItem, 'creator' | 'match' | 'creatorCandidates'>;

/**
 * 行を支払先ごとに畳み、並べる: 未登録ありが先 → 最終受信が新しい順 → 名前。
 * 名前・最終受信は最も新しく見えた行（lastSeenAt → id）から取る。
 */
export function groupPlanCreators(rows: readonly PlanCreatorRow[]): PlanCreatorGroup[] {
  const byKey = new Map<string, PlanCreatorRow[]>();
  for (const r of rows) {
    const key = payeeKey(r.platformId, r.creatorExternalId);
    const group = byKey.get(key);
    if (group) group.push(r);
    else byKey.set(key, [r]);
  }
  const groups = [...byKey.values()].map((group): PlanCreatorGroup => {
    let latest = group[0];
    let live = 0;
    let unregistered = 0;
    let goneUnbound = 0;
    for (const r of group) {
      if (
        r.lastSeenAt > latest.lastSeenAt ||
        (+r.lastSeenAt === +latest.lastSeenAt && r.id > latest.id)
      ) {
        latest = r;
      }
      if (r.goneAt === null) {
        live += 1;
        if (r.planId === null) unregistered += 1;
      } else if (r.planId === null) goneUnbound += 1;
    }
    return {
      platformId: latest.platformId,
      platform: latest.platform.name,
      creatorExternalId: latest.creatorExternalId,
      creatorName: latest.creatorName,
      lastReceivedAt: latest.lastSeenAt.toISOString(),
      planCount: live,
      unregisteredCount: unregistered,
      goneUnboundCount: goneUnbound,
      plans: [...group].sort(compareCollectedPlans).map(toCollectedPlanDto)
    };
  });
  return groups.sort(
    (a, b) =>
      Number(b.unregisteredCount > 0) - Number(a.unregisteredCount > 0) ||
      (a.lastReceivedAt < b.lastReceivedAt ? 1 : a.lastReceivedAt > b.lastReceivedAt ? -1 : 0) ||
      a.creatorName.localeCompare(b.creatorName) ||
      a.creatorExternalId.localeCompare(b.creatorExternalId)
  );
}

/** 届いたプランを読み出し、支払先ごとに畳む（クリエイターの対応は付けない） */
export async function loadPlanCreatorGroups(db: PrismaClient): Promise<PlanCreatorGroup[]> {
  const rows = await db.collectedPlan.findMany({
    select: {
      id: true,
      platformId: true,
      platform: { select: { name: true } },
      creatorExternalId: true,
      creatorName: true,
      name: true,
      fee: true,
      currency: true,
      description: true,
      adult: true,
      supporting: true,
      position: true,
      goneAt: true,
      planId: true,
      lastSeenAt: true,
      imagePath: true,
      imageHash: true
    }
  });
  return groupPlanCreators(rows.map((r) => ({ ...r, fee: r.fee.toNumber() })));
}
