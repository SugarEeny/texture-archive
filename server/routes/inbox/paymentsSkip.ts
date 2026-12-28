import type { Router } from 'express';
import { z } from 'zod';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import type {
  PaymentSkipRequest,
  PaymentSkipResponse
} from '../../helpers/inbox/payments/paymentDtoTypes';

/**
 * `POST /inbox/payments/skip` — 決済に「取り込まない」印（skippedAt）を付け外しする
 * （`docs/inbox-extension.md` §16-4。付けた決済は案に出さず、再投函でも書き換えない）。
 *
 * - 取り込み済み（contractId あり）の決済には付けられない（400）。外すのは常にできる
 * - 冪等。すでに付いている印は書き換えず（付けた時刻を保つ）、外れているものを外しても何も変わらない
 * - 1 つでも存在しない id があれば 404 で何も変えない。応答は印の状態が実際に変わった件数
 */
const skipBodySchema = z
  .object({
    paymentIds: z.array(z.number().int().positive()).min(1).max(1000),
    skipped: z.boolean()
  })
  .strict();

/** 型の相互代入で、zod の本文と境界中立の要求の型（フロントが import する）の一致を固定する */
function assertSameType<A, B>(
  ..._ok: [A] extends [B] ? ([B] extends [A] ? [] : [never]) : [never]
): void {}
assertSameType<z.infer<typeof skipBodySchema>, PaymentSkipRequest>();

export function registerPaymentsSkipRoutes(router: Router, db: PrismaClient) {
  router.post(
    '/inbox/payments/skip',
    asyncHandler(async (req, res) => {
      const parsed = skipBodySchema.safeParse(req.body);
      if (!parsed.success) throw new HttpError(400, '指定が正しくありません');
      const { paymentIds, skipped } = parsed.data;
      const ids = [...new Set(paymentIds)];

      const updated = await db.$transaction(async (tx) => {
        const rows = await tx.collectedPayment.findMany({
          where: { id: { in: ids } },
          select: { id: true, contractId: true }
        });
        if (rows.length !== ids.length) throw new HttpError(404, '決済が見つかりません');
        if (skipped && rows.some((r) => r.contractId !== null)) {
          throw new HttpError(400, '取り込み済みの決済には「取り込まない」印を付けられません');
        }
        const { count } = await tx.collectedPayment.updateMany({
          // 付けるのは未印のものだけ（時刻を保つ）、外すのは印のあるものだけ
          where: { id: { in: ids }, skippedAt: skipped ? null : { not: null } },
          data: { skippedAt: skipped ? new Date() : null }
        });
        return count;
      });
      const body: PaymentSkipResponse = { updated };
      res.json(body);
    })
  );
}
