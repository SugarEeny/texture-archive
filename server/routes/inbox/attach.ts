import type { Router } from 'express';
import { z } from 'zod';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { shortTextField } from '../../helpers/inbox/schemaFields';
import { resolvePlatformId } from '../../helpers/inbox/resolvePlatformId';
import { attachContent } from '../../helpers/inbox/attachContent';

/**
 * 採録と作品を結ぶ鍵を、既存の作品へ入れる口。
 *
 * **スコープは `contents:write`**（`apiScopeRules.ts`）。`apiScopes.ts` が
 * 「実体化は別 API で contents:write 側に寄せる」と宣言しているとおりで、収集プリセット
 * （inbox:read / inbox:write / master:read）の拡張キーでは叩けない。どの作品なのかを
 * 決めるのは人の判断で、拡張に任せると読み違いがそのまま別作品の購入になる。
 *
 * 鍵を `(platform, externalId)` で受けて `collected_metadata` の id では受けないのは、
 * 採録がまだ無い作品（人が作品 ID を手で入れた蔵書）にも同じ口を使えるようにするため。
 */
const attachBodySchema = z
  .object({
    platform: shortTextField('platform'),
    externalId: shortTextField('externalId'),
    contentId: z
      .number({ message: 'contentId は数値で指定してください' })
      .int({ message: 'contentId は整数で指定してください' })
      .positive({ message: 'contentId は正の整数で指定してください' }),
    /**
     * 人が取り込みダイアログで採録の購入を取り込んだか。true のときだけ、フォームが作った
     * 価格記録へ「この購入から取り込んだ」印を張る。**金額はここでは書かない**
     * （作品の支出を作るのはフォームだけ）。既定 false ＝ 未取り込みのまま残す
     */
    recordPurchase: z.boolean().default(false)
  })
  .strict();

export function registerAttachRoutes(router: Router, db: PrismaClient) {
  router.post(
    '/inbox/attach',
    asyncHandler(async (req, res) => {
      const parsed = attachBodySchema.safeParse(req.body);
      if (!parsed.success) {
        throw new HttpError(400, '紐付けの形式が正しくありません', {
          issues: parsed.error.issues
        });
      }
      const { platform, externalId, contentId, recordPurchase } = parsed.data;

      // 未登録の名前は作らずに突き返す（投函と同じ規則を共有する）
      const platformId = await resolvePlatformId(db, platform);

      const result = await attachContent(db, {
        platformId,
        externalId,
        contentId,
        recordPurchase
      });
      res.json(result);
    })
  );
}
