import type { PrismaClient } from '../../prismaClient';
import { ensureInboxPlatform } from '../ensureInboxPlatform';
import { toPaidDay, type PaymentsEnvelope } from './paymentsSchema';

/**
 * 投函された決済（`paymentsEnvelopeSchema` で検証済み）を受け皿（CollectedPayment）へ冪等に保存する
 * （`docs/inbox-extension.md` §16-3）。**SubscriptionContract は 1 行も書かない** —— 契約への取り込みは
 * 人が画面で確定する別の段。
 *
 * - 鍵は `(platformId, paymentId)`。同じ鍵の再投函は、まだ取り込んでいなければ**後勝ちで値を更新**する
 *   （paidAt・paidDay・amount・currency・支払先・extra）。
 * - **取り込み済み（`contractId` あり）の決済は何も書かない**（値が変わっていても）。件数は `kept`。
 *   契約はその決済の額・期間を裏付けにして作られているので、後から黙って変えると契約の根拠が崩れる。
 * - **「取り込まない」印（`skippedAt`）の行は、今までどおり値を後勝ちで更新し、印は残す。**
 *   拡張が履歴を全部送り直すたびに、人が付けた印が消えてはいけない。
 * - 履歴から消えた決済は触らない（送られた分だけを見る）。
 * - platform は採録と同じ `ensureInboxPlatform`（未登録は仮登録で受ける。0 件の投函は仮登録も作らない）。
 * - 1 トランザクション。途中で落ちても半端に残らない。
 */

export interface SavePaymentsResult {
  received: number;
  created: number;
  updated: number;
  unchanged: number;
  /** 取り込み済み（contractId あり）で書かなかった件数。値が同じでも違っても数える（unchanged には数えない） */
  kept: number;
  /** 解決したプラットフォームが仮登録のときだけ true（それ以外はキーごと出さない） */
  platformProvisional?: true;
}

type PaymentInput = PaymentsEnvelope['payments'][number];

/** 保存する列の値（比較にも書き込みにも同じものを使う） */
function toColumns(p: PaymentInput) {
  return {
    paidAt: new Date(p.paidAt),
    paidDay: toPaidDay(p.paidAt),
    amount: p.amount,
    currency: p.currency,
    payeeExternalId: p.payee.externalId,
    payeeName: p.payee.name,
    // サイト固有の項目は解釈せず JSON のまま持つ。無ければ null
    extra: p.extra ? JSON.stringify(p.extra) : null
  };
}

type Columns = ReturnType<typeof toColumns>;

interface ExistingRow {
  paymentId: string;
  paidAt: Date;
  paidDay: string;
  amount: { toNumber(): number };
  currency: string;
  payeeExternalId: string;
  payeeName: string;
  extra: string | null;
  contractId: number | null;
}

function isSame(row: ExistingRow, next: Columns): boolean {
  return (
    row.paidAt.getTime() === next.paidAt.getTime() &&
    row.paidDay === next.paidDay &&
    row.amount.toNumber() === next.amount &&
    row.currency === next.currency &&
    row.payeeExternalId === next.payeeExternalId &&
    row.payeeName === next.payeeName &&
    row.extra === next.extra
  );
}

export async function savePayments(
  db: PrismaClient,
  envelope: PaymentsEnvelope
): Promise<SavePaymentsResult> {
  const result: SavePaymentsResult = {
    received: envelope.payments.length,
    created: 0,
    updated: 0,
    unchanged: 0,
    kept: 0
  };
  // 0 件は仮登録も作らない（解決の前に返す）
  if (envelope.payments.length === 0) return result;

  const platform = await ensureInboxPlatform(db, {
    name: envelope.platform,
    type: 'subscription',
    declaredType: envelope.platformType
  });
  const platformId = platform.id;
  if (platform.provisional) result.platformProvisional = true;

  await db.$transaction(async (tx) => {
    const existing = await tx.collectedPayment.findMany({
      where: { platformId, paymentId: { in: envelope.payments.map((p) => p.paymentId) } }
    });
    const byId = new Map<string, ExistingRow>(existing.map((r) => [r.paymentId, r]));

    for (const p of envelope.payments) {
      const columns = toColumns(p);
      const row = byId.get(p.paymentId);
      if (!row) {
        await tx.collectedPayment.create({
          data: { platformId, paymentId: p.paymentId, ...columns }
        });
        result.created += 1;
        continue;
      }
      if (row.contractId !== null) {
        // 契約の裏付けの決済は書き換えない（値が同じでも違っても kept）
        result.kept += 1;
        continue;
      }
      if (isSame(row, columns)) {
        result.unchanged += 1;
        continue;
      }
      // contractId / skippedAt は data に含めない（触らない。skippedAt の行は値だけ更新して印を残す）
      await tx.collectedPayment.update({
        where: { platformId_paymentId: { platformId, paymentId: p.paymentId } },
        data: columns
      });
      result.updated += 1;
    }
  });
  return result;
}
