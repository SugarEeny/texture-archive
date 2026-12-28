import type { Router } from 'express';
import { z } from 'zod';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { resolvePlatformId } from '../../helpers/inbox/resolvePlatformId';
import { buildPayeeProposals } from '../../helpers/inbox/payments/payeeProposals';
import type {
  PaymentKeepOpenRequest,
  PaymentKeepOpenResponse
} from '../../helpers/inbox/payments/paymentDtoTypes';
import type { PaymentProposal } from '../../helpers/inbox/payments/planPaymentProposals';
import { toCalendarDay } from '../../helpers/stats/subscriptionBilling';
import { loadStatsSettings, toDayOptions } from '../stats/params';

/**
 * `POST /inbox/payments/keep-open` — 終了の案（`end`）を「継続のまま」にして見送る
 * （`docs/inbox-extension.md` §16。拡張がその月の決済をまだ送っていない間は、`end` の案が構造的に出るため）。
 *
 * サーバーで案を作り直し、その契約の `end` 案の最後の日が要求の `endedAt` と一致するときだけ、
 * `SubscriptionContract.dismissedEndDay` に書く（一致しなければ 409 = 案が古い）。契約の終わりは変えない。
 * 次の決済が結ばれると算出した終わりが動くので、印は自然に効かなくなる（`planPaymentProposals.ts`）。
 */
const keepOpenBodySchema = z
  .object({
    platform: z.string().min(1),
    payee: z.object({ externalId: z.string().min(1) }).strict(),
    contractId: z.number().int().positive(),
    endedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/)
  })
  .strict();

/** 型の相互代入で、zod の本文と境界中立の要求の型（フロントが import する）の一致を固定する */
function assertSameType<A, B>(
  ..._ok: [A] extends [B] ? ([B] extends [A] ? [] : [never]) : [never]
): void {}
assertSameType<z.infer<typeof keepOpenBodySchema>, PaymentKeepOpenRequest>();

export interface PaymentsKeepOpenDeps {
  dataDir?: string;
  /** 今日のカレンダー日。既定は統計設定の TZ で今を丸める（テストで差し替える） */
  today?: () => Promise<string>;
}

export function registerPaymentsKeepOpenRoutes(
  router: Router,
  db: PrismaClient,
  deps: PaymentsKeepOpenDeps = {}
) {
  const today =
    deps.today ??
    (async () => {
      if (deps.dataDir === undefined) throw new Error('dataDir か today のどちらかが要ります');
      return toCalendarDay(new Date(), toDayOptions(await loadStatsSettings(deps.dataDir)));
    });

  router.post(
    '/inbox/payments/keep-open',
    asyncHandler(async (req, res) => {
      const parsed = keepOpenBodySchema.safeParse(req.body);
      if (!parsed.success) throw new HttpError(400, '指定が正しくありません');
      const { platform, payee, contractId, endedAt } = parsed.data;

      const platformId = await resolvePlatformId(db, platform);
      const { rows, proposals } = await buildPayeeProposals(
        db,
        platformId,
        payee.externalId,
        await today()
      );
      if (rows.length === 0) throw new HttpError(404, '支払先の決済が見つかりません');
      const contract = await db.subscriptionContract.findUnique({
        where: { id: contractId },
        select: { id: true }
      });
      if (!contract) throw new HttpError(404, '契約が見つかりません');

      const end = proposals.find(
        (p): p is Extract<PaymentProposal, { kind: 'end' }> =>
          p.kind === 'end' && p.contractId === contractId
      );
      if (!end || end.endedAt !== endedAt) {
        throw new HttpError(
          409,
          '案が古くなっています。画面を開き直して、案を確かめ直してください'
        );
      }
      await db.subscriptionContract.update({
        where: { id: contractId },
        data: { dismissedEndDay: endedAt }
      });
      const body: PaymentKeepOpenResponse = { contractId };
      res.json(body);
    })
  );
}
