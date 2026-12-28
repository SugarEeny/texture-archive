import { Router } from 'express';
import type { PrismaClient } from '../helpers/prismaClient';
import { asyncHandler } from '../helpers/asyncHandler';
import { requireUserId } from '../helpers/requestUser';
import {
  requireReadableDashboard,
  requireWritableDashboard,
  parseDashboardIdParam,
  DASHBOARD_SELECT,
  DASHBOARD_SELECT_WITH_BODY
} from '../helpers/dashboardAccess';
import { ensureDefaultDashboard } from '../helpers/dashboard/defaultTemplate';
import { serializeDashboardBody } from '../helpers/dashboard/body';
import {
  createDashboardSchema,
  putDashboardSchema,
  patchDashboardSchema,
  reorderDashboardsSchema
} from '../helpers/dashboard/schema';
import { toSummaryDto, toDetailDto, parseDashboardInput } from './dashboardsDto';

/**
 * ユーザーが作るカスタムダッシュボード。
 *
 * 一覧は「自分の全件 + 他人の公開全件」で、中身（body）は載せない。
 * 公開ダッシュボードを開いても**データは閲覧者の権限で解決される**ため、
 * 公開経由でレーティング制限や非公開マイリストが漏れる経路は無い（schema.prisma のコメント参照）。
 *
 * 認可は helpers/dashboardAccess.ts に集約する（**編集は所有者のみ・admin も不可**）。
 */
export function createDashboardsRouter(db: PrismaClient) {
  const router = Router();

  router.get(
    '/dashboards',
    asyncHandler(async (req, res) => {
      const userId = requireUserId(req);
      // 既定ダッシュボードは seed でなくここで用意する（defaultTemplate.ts のコメント参照）。
      // 直後の取得がこの結果に依存するので、ここだけは直列
      await ensureDefaultDashboard(db, userId);

      // 自分の分と他人の公開分は互いに独立なので並列で引く
      const [own, shared] = await Promise.all([
        db.dashboard.findMany({
          where: { userId },
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
          select: DASHBOARD_SELECT
        }),
        db.dashboard.findMany({
          where: { isPublic: true, userId: { not: userId } },
          orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
          select: DASHBOARD_SELECT
        })
      ]);

      res.json([...own, ...shared].map((row) => toSummaryDto(row, userId)));
    })
  );

  /**
   * `/dashboards/order` は `/dashboards/:id` より**先に**登録する。
   * 後ろに置くと :id === 'order' として解釈され、並び替えが 404 になる。
   */
  router.put(
    '/dashboards/order',
    asyncHandler(async (req, res) => {
      const userId = requireUserId(req);
      const { ids } = parseDashboardInput(
        reorderDashboardsSchema,
        req.body,
        '並び順の入力値が不正です'
      );

      // 他人の ID が混ざるのは複数タブ・古い画面からの送信で普通に起きる。
      // 全体を 403 で失敗させず、自分の分だけ反映して受け流す
      const own = await db.dashboard.findMany({
        where: { userId, id: { in: ids } },
        select: { id: true }
      });
      const mine = new Set(own.map((row) => row.id));

      // 並び替えは互いに独立な UPDATE なので並列で流す
      await Promise.all(
        ids
          .filter((id) => mine.has(id))
          .map((id, index) => db.dashboard.update({ where: { id }, data: { sortOrder: index } }))
      );

      res.json({ success: true });
    })
  );

  router.get(
    '/dashboards/:id',
    asyncHandler(async (req, res) => {
      const userId = requireUserId(req);
      const row = await requireReadableDashboard(db, parseDashboardIdParam(req.params.id), userId);
      res.json(toDetailDto(row, userId));
    })
  );

  router.post(
    '/dashboards',
    asyncHandler(async (req, res) => {
      const userId = requireUserId(req);
      const { body, ...meta } = parseDashboardInput(
        createDashboardSchema,
        req.body,
        'ダッシュボードの入力値が不正です'
      );

      // 末尾に足す。0件なら 0 から始める
      const max = await db.dashboard.aggregate({ where: { userId }, _max: { sortOrder: true } });
      const created = await db.dashboard.create({
        data: {
          userId,
          ...meta,
          sortOrder: (max._max.sortOrder ?? -1) + 1,
          body: serializeDashboardBody(body)
        },
        select: DASHBOARD_SELECT_WITH_BODY
      });

      res.status(201).json(toDetailDto(created, userId));
    })
  );

  router.put(
    '/dashboards/:id',
    asyncHandler(async (req, res) => {
      const userId = requireUserId(req);
      const id = parseDashboardIdParam(req.params.id);
      await requireWritableDashboard(db, id, userId);
      const { body, ...meta } = parseDashboardInput(
        putDashboardSchema,
        req.body,
        'ダッシュボードの入力値が不正です'
      );

      const updated = await db.dashboard.update({
        where: { id },
        data: { ...meta, body: serializeDashboardBody(body) },
        select: DASHBOARD_SELECT_WITH_BODY
      });
      res.json(toDetailDto(updated, userId));
    })
  );

  router.patch(
    '/dashboards/:id',
    asyncHandler(async (req, res) => {
      const userId = requireUserId(req);
      const id = parseDashboardIdParam(req.params.id);
      await requireWritableDashboard(db, id, userId);
      // サイドバーからのリネーム・共有トグルは body を持っていないのでメタだけ更新する
      const patch = parseDashboardInput(
        patchDashboardSchema,
        req.body,
        'ダッシュボードの入力値が不正です'
      );

      const updated = await db.dashboard.update({
        where: { id },
        data: patch,
        select: DASHBOARD_SELECT
      });
      res.json(toSummaryDto(updated, userId));
    })
  );

  router.delete(
    '/dashboards/:id',
    asyncHandler(async (req, res) => {
      const userId = requireUserId(req);
      const id = parseDashboardIdParam(req.params.id);
      await requireWritableDashboard(db, id, userId);

      // 最後の1件でも消してよい。0件になれば次の GET が ensure でテンプレートを作り直す
      await db.dashboard.delete({ where: { id } });
      res.json({ success: true });
    })
  );

  return router;
}
