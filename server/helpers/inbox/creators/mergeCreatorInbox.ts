import { payeeKey, type PayeeCreatorMatch } from '../payments/payeeCreator';
import type { PayeeAggregate } from '../payments/payeeAggregates';
import type { PlanCreatorGroup } from '../plans/planCreators';
import type {
  CreatorInboxItem,
  CreatorInboxPayments,
  CreatorInboxPlans,
  CreatorInboxProfile
} from './creatorInboxDtoTypes';

/**
 * 決済・プラン・プロフィールを「サイト上のクリエイター」(platformId, externalId) 単位に束ねる
 * （`GET /inbox/creators`）。DB に触れない純関数。読み出しは呼び出し側（`loadCreatorInbox`）。
 */

/** 束ねる入力のプロフィール行。DB の行から必要な列だけ */
export interface MergeProfileRow {
  id: number;
  platformId: number;
  platform: string;
  creatorExternalId: string;
  name: string;
  lastSeenAt: Date;
  reflectedCreatorId: number | null;
}

export interface MergeCreatorInboxInput {
  payees: readonly PayeeAggregate[];
  plans: readonly PlanCreatorGroup[];
  profiles: readonly MergeProfileRow[];
  /** `resolvePayeeCreators` の戻り値（和集合の全員分。鍵は `payeeKey`） */
  resolved: ReadonlyMap<string, PayeeCreatorMatch>;
}

/**
 * プロフィールが未反映か。覚えた対応が無い、または反映先が覚えた対応のクリエイターと違う。
 * `rememberedCreatorId` は覚えた対応（match が remembered）のクリエイター ID、無ければ null
 */
export function isProfilePending(
  reflectedCreatorId: number | null,
  rememberedCreatorId: number | null
): boolean {
  return rememberedCreatorId === null || reflectedCreatorId !== rememberedCreatorId;
}

const rememberedIdOf = (m: PayeeCreatorMatch | undefined): number | null =>
  m?.match === 'remembered' && m.creator ? m.creator.id : null;

const openTotal = (o: PayeeAggregate['open']) => o.new + o.extend + o.review + o.end;

/** 決済日（YYYY-MM-DD）を、時刻の比較に載せる ISO にする */
const dayToIso = (day: string) => `${day}T00:00:00.000Z`;

interface Parts {
  payee?: PayeeAggregate;
  plan?: PlanCreatorGroup;
  profile?: MergeProfileRow;
}

function toItem(parts: Parts, resolved: PayeeCreatorMatch | undefined): CreatorInboxItem {
  const { payee, plan, profile } = parts;
  const times = [
    payee ? dayToIso(payee.latestPaidDay) : '',
    plan?.lastReceivedAt ?? '',
    profile ? profile.lastSeenAt.toISOString() : ''
  ];
  // ISO 文字列は辞書順が時刻順
  let lastReceivedAt = '';
  for (const t of times) if (t > lastReceivedAt) lastReceivedAt = t;

  const payments: CreatorInboxPayments | null = payee
    ? {
        pendingCount: payee.pendingCount,
        importedCount: payee.importedCount,
        latestPaidDay: payee.latestPaidDay,
        open: payee.open
      }
    : null;
  const plans: CreatorInboxPlans | null = plan
    ? {
        planCount: plan.planCount,
        unregisteredCount: plan.unregisteredCount,
        goneUnboundCount: plan.goneUnboundCount,
        plans: plan.plans
      }
    : null;
  const profileOut: CreatorInboxProfile | null = profile
    ? {
        id: profile.id,
        pending: isProfilePending(profile.reflectedCreatorId, rememberedIdOf(resolved))
      }
    : null;
  return {
    platformId: (payee?.platformId ?? plan?.platformId ?? profile?.platformId) as number,
    platform: payee?.platform ?? plan?.platform ?? (profile as MergeProfileRow).platform,
    externalId:
      payee?.payeeExternalId ??
      plan?.creatorExternalId ??
      (profile as MergeProfileRow).creatorExternalId,
    name: profile?.name ?? plan?.creatorName ?? (payee as PayeeAggregate).payeeName,
    lastReceivedAt,
    creator: resolved?.creator ?? null,
    match: resolved?.match ?? null,
    creatorCandidates: resolved?.candidates ?? [],
    payments,
    plans,
    profile: profileOut
  };
}

/** 何かが未処理か。決済は open の合計、プランは未登録 + 廃止待ち、プロフィールは pending */
function hasPending(item: CreatorInboxItem): boolean {
  return (
    (item.payments !== null && openTotal(item.payments.open) > 0) ||
    (item.plans !== null && item.plans.unregisteredCount + item.plans.goneUnboundCount > 0) ||
    item.profile?.pending === true
  );
}

/** 並び: 未処理あり → 最終受信が新しい順 → 名前 → 外部 ID */
export function mergeCreatorInbox(input: MergeCreatorInboxInput): CreatorInboxItem[] {
  const byKey = new Map<string, Parts>();
  const slot = (key: string): Parts => {
    const found = byKey.get(key);
    if (found) return found;
    const created: Parts = {};
    byKey.set(key, created);
    return created;
  };
  for (const p of input.payees) slot(payeeKey(p.platformId, p.payeeExternalId)).payee = p;
  for (const p of input.plans) slot(payeeKey(p.platformId, p.creatorExternalId)).plan = p;
  for (const p of input.profiles) slot(payeeKey(p.platformId, p.creatorExternalId)).profile = p;

  const items = [...byKey].map(([key, parts]) => {
    const item = toItem(parts, input.resolved.get(key));
    return { item, pending: hasPending(item) };
  });
  items.sort(
    (a, b) =>
      Number(b.pending) - Number(a.pending) ||
      (a.item.lastReceivedAt < b.item.lastReceivedAt
        ? 1
        : a.item.lastReceivedAt > b.item.lastReceivedAt
          ? -1
          : 0) ||
      a.item.name.localeCompare(b.item.name) ||
      a.item.externalId.localeCompare(b.item.externalId)
  );
  return items.map((x) => x.item);
}

export interface CountPendingCreatorsInput {
  /** 未処理の案がある決済の支払先の鍵（`payeeKey`） */
  pendingPaymentKeys: Iterable<string>;
  /** 未登録（または廃止待ち）のプランがあるクリエイターの鍵 */
  unregisteredPlanKeys: Iterable<string>;
  profiles: readonly {
    platformId: number;
    creatorExternalId: string;
    reflectedCreatorId: number | null;
  }[];
  /** 覚えた対応表: 鍵 → クリエイター ID */
  remembered: ReadonlyMap<string, number>;
}

/** 何かが未処理の人の数（件数 API 用）。重い読み出しをせず、軽いクエリの結果から数える */
export function countPendingCreators(input: CountPendingCreatorsInput): number {
  const keys = new Set<string>([...input.pendingPaymentKeys, ...input.unregisteredPlanKeys]);
  for (const p of input.profiles) {
    const key = payeeKey(p.platformId, p.creatorExternalId);
    if (isProfilePending(p.reflectedCreatorId, input.remembered.get(key) ?? null)) keys.add(key);
  }
  return keys.size;
}
