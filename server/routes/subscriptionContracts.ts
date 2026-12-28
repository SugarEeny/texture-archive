import { Router } from 'express';
import type { PrismaClient } from '../helpers/prismaClient';
import { asyncHandler } from '../helpers/asyncHandler';
import { HttpError } from '../helpers/HttpError';
import { createRequireAdmin } from '../helpers/auth';
import { mapPrismaError } from '../helpers/prismaErrorHandler';
import { assertContractIsPlaceable } from '../helpers/subscriptionContracts/placeContract';
import { buildContractData, parseContractBody, toContractDto } from './subscriptionContractsDto';

/**
 * サブスク契約（= 支払いの単位）の CRUD。**admin 限定**。
 *
 * 契約は金額そのもので、`/stats/money` や `/contents/:id/price-records` と同じ機微さを持つ。
 * `createWriteGuard` は GET を素通しするため、GET も含めてここで塞ぐ。
 *
 * **パスを '/subscription-contracts' に限定するのが要点**。`router.use(createRequireAdmin())`
 * と書くと、本ルータを素通りする他の `/api` リクエストまで 403 になる
 * （priceRecords.ts / users.ts / stats/money.ts と同じ理由）。
 *
 * 日付は `YYYY-MM-DD` で受け取り `YYYY-MM-DD` で返す（変換規約は
 * `subscriptionContractsDto.ts` の冒頭コメント）。
 */

/** 一覧の表示名（作者名 / プラン名・プラットフォーム名）を1クエリで揃える */
const CONTRACT_INCLUDE = {
  plan: {
    select: {
      id: true,
      name: true,
      archivedAt: true,
      author: { select: { name: true, distinguishingText: true } }
    }
  },
  platform: { select: { id: true, name: true, type: true } },
  // この契約に結ばれた決済（§16）の件数。契約の削除前に「N 件の決済が未取り込みに戻る」を見せるため
  _count: { select: { collectedPayments: true } }
} as const;

/** Express 5 の `req.params` は `string | string[]`。数値以外は Prisma へ渡す前に 400 で止める */
function parseId(raw: unknown): number {
  const id = Number(raw);
  if (!Number.isInteger(id)) throw new HttpError(400, '契約 ID が不正です');
  return id;
}

export function createSubscriptionContractsRouter(db: PrismaClient) {
  const router = Router();

  router.use('/subscription-contracts', createRequireAdmin());

  router.get(
    '/subscription-contracts',
    asyncHandler(async (_req, res) => {
      // 廃止済みプラン（archivedAt != null）の契約も返す。過去の支出を編集できなくなるため
      const rows = await db.subscriptionContract.findMany({
        include: CONTRACT_INCLUDE,
        orderBy: [{ startedAt: 'desc' }, { id: 'desc' }]
      });
      res.json(rows.map((row) => toContractDto(row)));
    })
  );

  router.post(
    '/subscription-contracts',
    asyncHandler(async (req, res) => {
      const input = parseContractBody(req.body);
      const data = buildContractData(input);
      try {
        const row = await db.$transaction(async (tx) => {
          await assertContractIsPlaceable(tx, input);
          return tx.subscriptionContract.create({ data, include: CONTRACT_INCLUDE });
        });
        res.status(201).json(toContractDto(row));
      } catch (e) {
        mapPrismaError(e, { duplicate: '同じ取り込み元・外部参照キーの契約が既にあります' });
      }
    })
  );

  // 部分更新にすると交差検証（排他・once の終了日・期間重複）が既存行とのマージ前提になり、
  // 片方だけ送られたときに矛盾した状態を作れてしまう。PUT は全項目の置き換えとする
  router.put(
    '/subscription-contracts/:id',
    asyncHandler(async (req, res) => {
      const id = parseId(req.params.id);
      const input = parseContractBody(req.body);
      const data = buildContractData(input);
      try {
        const row = await db.$transaction(async (tx) => {
          const current = await tx.subscriptionContract.findUnique({
            where: { id },
            select: { id: true }
          });
          if (!current) throw new HttpError(404, '契約が見つかりません');
          await assertContractIsPlaceable(tx, input, id);
          return tx.subscriptionContract.update({ where: { id }, data, include: CONTRACT_INCLUDE });
        });
        res.json(toContractDto(row));
      } catch (e) {
        mapPrismaError(e, {
          notFound: '契約が見つかりません',
          duplicate: '同じ取り込み元・外部参照キーの契約が既にあります'
        });
      }
    })
  );

  router.delete(
    '/subscription-contracts/:id',
    asyncHandler(async (req, res) => {
      const id = parseId(req.params.id);
      // 結ばれた決済（CollectedPayment.contractId）は onDelete: SetNull で消えずに未取り込みへ戻る。
      // 他に契約を参照するものは無いので、deleteMany で 404 判定まで1クエリにまとめる
      const { count } = await db.subscriptionContract.deleteMany({ where: { id } });
      if (count === 0) throw new HttpError(404, '契約が見つかりません');
      res.json({ success: true });
    })
  );

  return router;
}
