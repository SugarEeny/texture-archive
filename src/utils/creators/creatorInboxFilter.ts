// クリエイターの取り込み（`/inbox/creators`）の左ペインの、キー・絞り込み・集計・行の表示を作る純関数。
// 決済（`utils/payments/payeeFilter.ts`）・プラン（`utils/plans/planCreatorFilter.ts`）と同じ作りで、
// かな検索の規則は `matchesNameQuery` を再利用する。行・チップ・タブのバッジは同じ未処理件数で数える。

import type { CreatorInboxItem } from '../../../server/helpers/inbox/creators/creatorInboxDtoTypes';
import type { InboxDetailViewOptions } from '../../hooks/inbox/useInboxDetailView';
import { PAYEE_DETAIL_OPTIONS, matchesNameQuery } from '../payments/payeeFilter';

/** クリエイターのキー。`<platformId>:<externalId>`（決済の支払先・プランのキーと同じ形） */
export function creatorInboxKeyOf(
  item: Pick<CreatorInboxItem, 'platformId' | 'externalId'>
): string {
  return `${item.platformId}:${item.externalId}`;
}

/**
 * `useInboxDetailView` にそのまま渡す設定（`?creator=`）。**参照を安定させる**ためトップレベルに 1 つだけ置く。
 * 値の往復は支払先・プランと同じ。
 */
export const CREATOR_INBOX_DETAIL_OPTIONS: InboxDetailViewOptions<CreatorInboxItem, string> = {
  param: 'creator',
  parse: PAYEE_DETAIL_OPTIONS.parse,
  keyOf: creatorInboxKeyOf,
  serialize: PAYEE_DETAIL_OPTIONS.serialize
};

/** 詳細のタブ = データの種類 */
export type CreatorTab = 'profile' | 'plans' | 'payments';
/** チップで選べる絞り込みの種類。unmatched は「マスタのクリエイターに未対応」 */
export type CreatorKind = 'payments' | 'plans' | 'profile' | 'unmatched';

type PaymentsPart = Pick<CreatorInboxItem, 'payments'>;
type PlansPart = Pick<CreatorInboxItem, 'plans'>;
type ProfilePart = Pick<CreatorInboxItem, 'profile'>;

/** 決済の未処理 = 案の種類の合計（end だけ残った人も数える）。無ければ 0 */
export function paymentsPending({ payments }: PaymentsPart): number {
  if (!payments) return 0;
  const { new: n, extend, review, end } = payments.open;
  return n + extend + review + end;
}

/** プランの未処理 = 未登録 + 消えて結ばれていない。無ければ 0 */
export function plansPending({ plans }: PlansPart): number {
  return plans ? plans.unregisteredCount + plans.goneUnboundCount : 0;
}

/** プロフィールの未処理。未反映なら 1（件数を持たない種類なので 0 / 1） */
export function profilePending({ profile }: ProfilePart): number {
  return profile?.pending ? 1 : 0;
}

export function isCreatorPending(item: CreatorInboxItem): boolean {
  return paymentsPending(item) + plansPending(item) + profilePending(item) > 0;
}

function matchesKind(item: CreatorInboxItem, kind: CreatorKind): boolean {
  switch (kind) {
    case 'payments':
      return paymentsPending(item) > 0;
    case 'plans':
      return plansPending(item) > 0;
    case 'profile':
      return profilePending(item) > 0;
    case 'unmatched':
      return item.match === null;
  }
}

export interface CreatorInboxFilterState {
  /** null は全プラットフォーム */
  platformId: number | null;
  /** 選んだ種類。空は指定なし。複数は OR */
  kinds: readonly CreatorKind[];
  /** 「処理済みも表示」。OFF は何かが未処理の人だけ、ON は全員 */
  showDone: boolean;
  /** クリエイター名の検索語。空（空白だけ含む）は指定なし */
  q: string;
}

type PopulationFilter = Pick<CreatorInboxFilterState, 'platformId' | 'q'>;

function inPopulation(item: CreatorInboxItem, { platformId, q }: PopulationFilter): boolean {
  return (platformId === null || item.platformId === platformId) && matchesNameQuery(item.name, q);
}

/**
 * 絞り込み。「処理済みも表示」OFF は何かが未処理の人だけ。種類を選んでいれば、その種類が
 * 未処理の人（未対応は match === null）の OR を更に重ねる。
 */
export function filterCreatorInbox(
  items: readonly CreatorInboxItem[],
  state: CreatorInboxFilterState
): CreatorInboxItem[] {
  return items.filter(
    (i) =>
      inPopulation(i, state) &&
      (state.showDone || isCreatorPending(i)) &&
      (state.kinds.length === 0 || state.kinds.some((k) => matchesKind(i, k)))
  );
}

export interface CreatorKindCounts extends Record<CreatorKind, number> {
  /** 母数（プラットフォームと検索だけを効かせた人数） */
  total: number;
}

/** チップの人数と母数。**プラットフォームと検索だけ**を効かせた母集団で数える（表示トグル・種類は効かせない） */
export function countCreatorKinds(
  items: readonly CreatorInboxItem[],
  pop: PopulationFilter
): CreatorKindCounts {
  const counts: CreatorKindCounts = { total: 0, payments: 0, plans: 0, profile: 0, unmatched: 0 };
  for (const i of items) {
    if (!inPopulation(i, pop)) continue;
    counts.total += 1;
    for (const k of ['payments', 'plans', 'profile', 'unmatched'] as const) {
      if (matchesKind(i, k)) counts[k] += 1;
    }
  }
  return counts;
}

/** 一覧が空のときの理由 */
export type CreatorEmptyReason = 'none' | 'filtered' | 'allDone';

/**
 * 空の理由。全体が 0 件 → none / プラットフォーム・検索語・種類のどれかが効いている → filtered /
 * それ以外（全員が処理済みで隠れている）→ allDone
 */
export function creatorEmptyReason(
  totalCount: number,
  { platformId, q, kinds }: Pick<CreatorInboxFilterState, 'platformId' | 'q' | 'kinds'>
): CreatorEmptyReason {
  if (totalCount === 0) return 'none';
  if (platformId !== null || q.trim() !== '' || kinds.length > 0) return 'filtered';
  return 'allDone';
}

export interface CreatorsSummary {
  creatorCount: number;
  /** 何かが未処理の人 */
  pendingCount: number;
  /** キャプション右端。PC は長い文、SP は短い文（数字は桁区切り） */
  caption: { pc: string; sp: string };
}

/** キャプションの集計。**表示している人**の人数と、そのうち未処理の人数 */
export function summarizeCreators(items: readonly CreatorInboxItem[]): CreatorsSummary {
  const pendingCount = items.filter(isCreatorPending).length;
  const n = pendingCount.toLocaleString();
  return {
    creatorCount: items.length,
    pendingCount,
    caption: { pc: `未処理のクリエイター ${n} 人`, sp: `未処理 ${n} 人` }
  };
}

/** 行の 2 行目の 1 区切り。pending は強調、false は muted で描く */
export interface CreatorRowSegment {
  kind: Exclude<CreatorKind, 'unmatched'>;
  text: string;
  pending: boolean;
}

/** 行の 2 行目。決済 → プラン → プロフィールの順で、データの無い種類は出さない */
export function creatorRowSegments(item: CreatorInboxItem): CreatorRowSegment[] {
  const segments: CreatorRowSegment[] = [];
  if (item.payments) {
    const n = paymentsPending(item);
    segments.push(
      n > 0
        ? { kind: 'payments', text: `決済 ${n}`, pending: true }
        : { kind: 'payments', text: '決済 済', pending: false }
    );
  }
  if (item.plans) {
    const n = plansPending(item);
    segments.push(
      n > 0
        ? { kind: 'plans', text: `プラン ${n}`, pending: true }
        : { kind: 'plans', text: 'プラン 済', pending: false }
    );
  }
  if (item.profile) {
    segments.push(
      item.profile.pending
        ? { kind: 'profile', text: 'プロフィール 未', pending: true }
        : { kind: 'profile', text: 'プロフィール 済', pending: false }
    );
  }
  return segments;
}

/** 最初に開くタブ。プロフィール → プラン → 決済の順で最初に未処理がある種類、無ければデータのある最初の種類 */
export function initialCreatorTab(item: CreatorInboxItem): CreatorTab {
  const order: Array<{ tab: CreatorTab; has: boolean; pending: boolean }> = [
    { tab: 'profile', has: item.profile !== null, pending: profilePending(item) > 0 },
    { tab: 'plans', has: item.plans !== null, pending: plansPending(item) > 0 },
    { tab: 'payments', has: item.payments !== null, pending: paymentsPending(item) > 0 }
  ];
  return (order.find((o) => o.pending) ?? order.find((o) => o.has))?.tab ?? 'profile';
}

/** 最後に届いた日（ローカル日付）。`YYYY-MM-DD`。読めなければ空 */
export function receivedDay(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}
