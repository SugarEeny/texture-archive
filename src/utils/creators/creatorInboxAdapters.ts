// クリエイターの取り込み（`/inbox/creators`）の 1 行を、既存の決済・プランの部品が要る形へ写す。
import type { CreatorInboxItem } from '../../../server/helpers/inbox/creators/creatorInboxDtoTypes';
import type { PlanCreatorItem } from '../../../server/helpers/inbox/plans/planDtoTypes';

/** プランの確定（`usePlanCreatorConfirm`）と届いたプランの欄へ渡す形。プランが無い人は 0 件 */
export function toPlanCreatorItem(item: CreatorInboxItem): PlanCreatorItem {
  return {
    platformId: item.platformId,
    platform: item.platform,
    creatorExternalId: item.externalId,
    creatorName: item.name,
    lastReceivedAt: item.lastReceivedAt,
    planCount: item.plans?.planCount ?? 0,
    unregisteredCount: item.plans?.unregisteredCount ?? 0,
    goneUnboundCount: item.plans?.goneUnboundCount ?? 0,
    creator: item.creator,
    match: item.match,
    creatorCandidates: item.creatorCandidates,
    plans: item.plans?.plans ?? []
  };
}

/** 決済の案を取る `usePaymentProposals(platform, payee, creatorId)` が要る支払先の指定 */
export interface PayeeRef {
  platformId: number;
  /** プラットフォーム名（案の API はこれで引く） */
  platform: string;
  /** 支払先のサイト上の ID */
  payee: string;
  payeeName: string;
}

export function toPayeeRef(item: CreatorInboxItem): PayeeRef {
  return {
    platformId: item.platformId,
    platform: item.platform,
    payee: item.externalId,
    payeeName: item.name
  };
}
