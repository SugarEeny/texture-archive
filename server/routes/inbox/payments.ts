import type { Router } from 'express';
import { Prisma, type PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { paymentsEnvelopeSchema } from '../../helpers/inbox/payments/paymentsSchema';
import { savePayments } from '../../helpers/inbox/payments/savePayments';
import type { PaymentDto } from '../../helpers/inbox/payments/paymentDtoTypes';
import { parsePage, parsePageSize } from './paging';

/**
 * 定額支援の決済履歴（`docs/inbox-extension.md` §16）。
 *
 * - `POST /inbox/payments`（`inbox:write`）: 拡張が決済を 1 件ずつそのまま投函する。受け皿
 *   （CollectedPayment）へ冪等に溜めるだけで、**契約（SubscriptionContract）は 1 行も書かない**。
 * - `GET /inbox/payments`（`money:read`）: 受け皿の行の一覧。支払った額を返すので、購入の一覧
 *   （`/inbox/purchases`）と同じく拡張の収集キー（inbox:*）には読ませない（`apiScopeRules.ts`）。
 *
 * ボディ上限は `/api/inbox` の前置きパーサ（`jsonBodyParsers.ts`、3 MiB）が覆う。
 */
export function registerPaymentRoutes(router: Router, db: PrismaClient) {
  router.post(
    '/inbox/payments',
    asyncHandler(async (req, res) => {
      const parsed = paymentsEnvelopeSchema.safeParse(req.body);
      if (!parsed.success) {
        // 採録の投函と同じく issues をそのまま返す（送り主は拡張で、どの項目がなぜ弾かれたかが要る）
        throw new HttpError(400, '決済の形式が正しくありません', { issues: parsed.error.issues });
      }
      res.json(await savePayments(db, parsed.data));
    })
  );

  router.get(
    '/inbox/payments',
    asyncHandler(async (req, res) => {
      const where = buildPaymentWhere(req.query);
      const page = parsePage(req.query.page);
      const pageSize = parsePageSize(req.query.pageSize);

      const [total, rows] = await Promise.all([
        db.collectedPayment.count({ where }),
        db.collectedPayment.findMany({
          where,
          select: PAYMENT_SELECT,
          // 決済日の新しい順。同じ日は決済時刻、最後に id で並びが揺れないようにする
          orderBy: [{ paidDay: 'desc' }, { paidAt: 'desc' }, { id: 'desc' }],
          skip: (page - 1) * pageSize,
          take: pageSize
        })
      ]);

      res.json({ items: rows.map(toPaymentDto), total, page, pageSize });
    })
  );
}

export const PAYMENT_SELECT = {
  id: true,
  platformId: true,
  platform: { select: { name: true, billingPeriod: true } },
  paymentId: true,
  paidAt: true,
  paidDay: true,
  amount: true,
  currency: true,
  payeeExternalId: true,
  payeeName: true,
  extra: true,
  receivedAt: true,
  contractId: true,
  skippedAt: true
} as const;

export type PaymentRow = Prisma.CollectedPaymentGetPayload<{ select: typeof PAYMENT_SELECT }>;

/** `extra` は保存時に `JSON.stringify` した文字列。壊れていれば null（画面は無いものとして扱う） */
function parseExtra(raw: string | null): Record<string, string | number> | null {
  if (raw === null) return null;
  try {
    return JSON.parse(raw) as Record<string, string | number>;
  } catch {
    return null;
  }
}

export function toPaymentDto(row: PaymentRow): PaymentDto {
  return {
    id: row.id,
    platformId: row.platformId,
    platform: row.platform.name,
    paymentId: row.paymentId,
    paidAt: row.paidAt.toISOString(),
    paidDay: row.paidDay,
    // Decimal をそのまま JSON にすると内部表現で出るので数値へ落とす（整数の額で精度は失われない）
    amount: Number(row.amount),
    currency: row.currency,
    payee: { externalId: row.payeeExternalId, name: row.payeeName },
    extra: parseExtra(row.extra),
    receivedAt: row.receivedAt.toISOString(),
    /** 取り込み先の契約。null なら未取り込み */
    contractId: row.contractId,
    skipped: row.skippedAt !== null
  };
}

/**
 * 絞り込み。`platform` は未登録の名前でも 400 にしない（空配列。絞り込みは検索であって投函ではない。
 * 購入の一覧と同じ判断）。`state` は pending（未取り込みで、取り込まないとも決めていない）/
 * imported（契約あり）/ skipped（取り込まないと決めた）。知らない値は無視する。
 */
function buildPaymentWhere(query: Record<string, unknown>): Prisma.CollectedPaymentWhereInput {
  const where: Prisma.CollectedPaymentWhereInput = {};
  const platform = query.platform;
  if (typeof platform === 'string' && platform !== '') {
    // 保存側が NFC で持つので検索側も揃える
    where.platform = { name: platform.normalize('NFC') };
  }
  const payee = query.payee;
  if (typeof payee === 'string' && payee !== '') {
    where.payeeExternalId = payee.normalize('NFC');
  }
  if (query.state === 'imported') where.contractId = { not: null };
  if (query.state === 'skipped') where.skippedAt = { not: null };
  if (query.state === 'pending') {
    where.contractId = null;
    where.skippedAt = null;
  }
  return where;
}
