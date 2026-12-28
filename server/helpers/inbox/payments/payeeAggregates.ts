import type { PrismaClient } from '../../prismaClient';
import type { PaymentRow } from '../../../routes/inbox/payments';
import { payeeKey } from './payeeCreator';
import { findContracts, proposalsOf } from './payeeProposals';
import type { PayeeListItem, PayeeOpenCounts } from './paymentDtoTypes';
import type { PaymentProposal } from './planPaymentProposals';

/** 支払先ごとの集計（クリエイターの対応はまだ付かない） */
export type PayeeAggregate = Omit<PayeeListItem, 'creator' | 'match'>;

/**
 * 決済の行（決済日の昇順）を支払先ごとに畳み、並べて返す。
 * 案の件数は全決済と結ばれた契約を 1 クエリで引き、支払先ごとにメモリで数える。
 * 並び: 未処理の案あり（end だけ残った支払先を含む）が先 → 最新の決済日が新しい順 → 支払先 ID。
 */
export async function loadPayeeAggregates(
  db: PrismaClient,
  rows: PaymentRow[],
  today: string
): Promise<PayeeAggregate[]> {
  const contracts = await findContracts(db, rows);
  const contractById = new Map(contracts.map((c) => [c.id, c]));

  const groups = new Map<string, PaymentRow[]>();
  // 配列を作り直すと 1 人の決済が N 件で N² になるので push で積む
  for (const r of rows) {
    const key = payeeKey(r.platformId, r.payeeExternalId);
    const group = groups.get(key);
    if (group) group.push(r);
    else groups.set(key, [r]);
  }

  const aggregates = [...groups.values()].map((group) => {
    const groupContracts = [
      ...new Set(group.flatMap((r) => (r.contractId === null ? [] : [r.contractId])))
    ].flatMap((id) => contractById.get(id) ?? []);
    return aggregate(group, openCounts(proposalsOf(group, groupContracts, today)));
  });
  return aggregates.sort(
    (a, b) =>
      Number(openTotal(b.open) > 0) - Number(openTotal(a.open) > 0) ||
      (a.latestPaidDay < b.latestPaidDay ? 1 : a.latestPaidDay > b.latestPaidDay ? -1 : 0) ||
      a.payeeExternalId.localeCompare(b.payeeExternalId)
  );
}

function openCounts(proposals: PaymentProposal[]): PayeeOpenCounts {
  const open: PayeeOpenCounts = { new: 0, extend: 0, review: 0, end: 0 };
  for (const p of proposals) open[p.kind] += 1;
  return open;
}

const openTotal = (o: PayeeOpenCounts) => o.new + o.extend + o.review + o.end;

/** 1 支払先の決済（決済日の昇順）から行を作る。表示名・最新の決済日は最新の決済（決済日 → 決済時刻 → id）から */
function aggregate(rows: PaymentRow[], open: PayeeOpenCounts): PayeeAggregate {
  const latest = rows[rows.length - 1];
  return {
    platformId: latest.platformId,
    platform: latest.platform.name,
    payeeExternalId: latest.payeeExternalId,
    payeeName: latest.payeeName,
    pendingCount: rows.filter((r) => r.contractId === null && r.skippedAt === null).length,
    importedCount: rows.filter((r) => r.contractId !== null).length,
    latestPaidDay: latest.paidDay,
    open
  };
}
