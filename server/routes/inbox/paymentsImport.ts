import type { Router } from 'express';
import { z } from 'zod';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import type {
  PaymentImportRequest,
  PaymentImportResponse
} from '../../helpers/inbox/payments/paymentDtoTypes';
import { linkAndReflectAccounts } from '../../helpers/inbox/accounts/linkAccounts';
import { importProposal } from '../../helpers/inbox/payments/importProposal';
import { toCalendarDay } from '../../helpers/stats/subscriptionBilling';
import { loadStatsSettings, toDayOptions } from '../stats/params';

/**
 * `POST /inbox/payments/import` — 決済の案（新規 / 延長 / 終了）を人が確定する
 * （`docs/inbox-extension.md` §16-4）。案はサーバーが畳み直して照合するので、古い案は 409。
 * 契約を書く口なので、認可は手入力の契約ルートと同じく admin 側（`apiScopeRules.ts` で足す）。
 */

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const id = z.number().int().positive();

const importBodySchema = z
  .object({
    platform: z.string().min(1),
    payee: z.object({ externalId: z.string().min(1) }).strict(),
    kind: z.enum(['new', 'extend', 'end']),
    paymentIds: z.array(id).min(1).max(1000),
    contractId: id.optional(),
    target: z
      .union([
        z.object({ planId: id }).strict(),
        z.object({ platformId: id }).strict(),
        z.object({ collectedPlanId: id }).strict()
      ])
      .optional(),
    startedAt: day.optional(),
    endedAt: day.nullable().optional(),
    amount: z.number().min(0).optional(),
    currency: z.string().min(1).optional(),
    creatorId: id.optional()
  })
  .strict();

/** 型の相互代入で、zod の本文と境界中立の要求の型（フロントが import する）の一致を固定する */
function assertSameType<A, B>(
  ..._ok: [A] extends [B] ? ([B] extends [A] ? [] : [never]) : [never]
): void {}
assertSameType<z.infer<typeof importBodySchema>, PaymentImportRequest>();

export interface PaymentsImportDeps {
  dataDir: string;
  /** 今日のカレンダー日。既定は統計設定の TZ で今を丸める（テストで差し替える） */
  today?: () => Promise<string>;
}

export function registerPaymentsImportRoutes(
  router: Router,
  db: PrismaClient,
  deps: PaymentsImportDeps
) {
  const today =
    deps.today ??
    (async () => toCalendarDay(new Date(), toDayOptions(await loadStatsSettings(deps.dataDir))));

  router.post(
    '/inbox/payments/import',
    asyncHandler(async (req, res) => {
      const parsed = importBodySchema.safeParse(req.body);
      if (!parsed.success) throw new HttpError(400, '取り込みの指定が正しくありません');
      const { payee, ...rest } = parsed.data;
      const result: PaymentImportResponse = await importProposal(
        db,
        { ...rest, payeeExternalId: payee.externalId },
        await today(),
        deps.dataDir
      );
      if (rest.creatorId !== undefined) await linkAndReflectAccounts(db, deps.dataDir);
      res.json(result);
    })
  );
}
