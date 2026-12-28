import type { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { findOwnedElsewhere } from '../../helpers/inbox/ownedElsewhere/findOwnedElsewhere';
import { ownedElsewhereQuerySchema } from '../../helpers/inbox/ownedElsewhere/ownedElsewhereSchema';
import type { OwnedElsewhereResponse } from '../../helpers/inbox/ownedElsewhere/ownedElsewhereDtoTypes';

/**
 * 別のサイトで持っている作品の照会（`docs/inbox-owned-elsewhere.schema.json`）。
 *
 * - `POST /inbox/owned-elsewhere`（`inbox:read`）: 拡張が商品ページの作品を最大 50 件まで送り、
 *   蔵書の作品・購入のある採録との一致と候補を返す。POST なのは題名が長く件数を運ぶため。
 *   **何も書かない**（作品も採録も作らない）。応答に金額の項目は無い（money:read を要さない）。
 *   例外は errorHandler が 500 にして logger へ出す（既存の inbox ルートと同じ）。
 */
export function registerOwnedElsewhereRoute(router: Router, db: PrismaClient) {
  router.post(
    '/inbox/owned-elsewhere',
    asyncHandler(async (req, res) => {
      const parsed = ownedElsewhereQuerySchema.safeParse(req.body);
      if (!parsed.success) {
        throw new HttpError(400, '照会の形式が正しくありません', { issues: parsed.error.issues });
      }
      const results = await findOwnedElsewhere(db, parsed.data.works);
      const body: OwnedElsewhereResponse = { results };
      res.json(body);
    })
  );
}
