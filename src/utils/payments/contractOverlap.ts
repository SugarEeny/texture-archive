// 案のカード（既存の契約に追加）の「別の契約と期間が重なる」注記を作る純関数（§16、計画 D4）。
// サーバーの重複判定（同じ対象どうし）とは別物で、**同じ支払先の別プランの契約**との交差を画面で見せる
// だけの参考情報。本当に重なるかどうかは、確定時の 409 で決まる。

import type { PaymentContractDto } from '../../../server/helpers/inbox/payments/paymentDtoTypes';
import { periodsOverlap } from '../../../server/helpers/subscriptionContracts/contractPeriod';

/**
 * `target` と期間が重なる別の契約（無ければ null）。自分自身・同じプランの契約・単発（once）は除く。
 * 複数あれば開始日の早いもの。期間は閉区間で、同じ日に終わって始まる契約は重なる（翌日からなら重ならない）。
 */
export function findOverlappingContract(
  target: PaymentContractDto,
  contracts: readonly PaymentContractDto[]
): PaymentContractDto | null {
  const found = contracts
    .filter(
      (c) =>
        c.id !== target.id &&
        c.cycle !== 'once' &&
        !(target.planId !== null && c.planId === target.planId) &&
        periodsOverlap(c, target)
    )
    .sort((a, b) => (a.startedAt < b.startedAt ? -1 : a.startedAt > b.startedAt ? 1 : a.id - b.id));
  return found[0] ?? null;
}
