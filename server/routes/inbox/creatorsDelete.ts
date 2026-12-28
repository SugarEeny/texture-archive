import type { Router } from 'express';
import { z } from 'zod';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { logger } from '../../helpers/logger';
import { shortTextField } from '../../helpers/inbox/schemaFields';
import { removeProfileImageDir } from '../../helpers/inbox/creatorProfiles/profileImageStore';
import { removePlanImageDir } from '../../helpers/inbox/plans/planImageStore';
import type {
  CreatorInboxDeleteRequest,
  CreatorInboxDeleteResponse
} from '../../helpers/inbox/creators/creatorInboxDtoTypes';

/**
 * `POST /inbox/creators/delete` — サイト上のクリエイター 1 人（platformId + externalId）の
 * 届いたプランとプロフィールを、受け皿から消す。
 *
 * 認可はルータ先頭の `createRequireAdmin()`（`index.ts`）で既に閉じており、スコープ表
 * （`apiScopeRules/inboxRules.ts`）でも `admin` に寄せてある（拡張のキーで受け皿を空にさせない）。
 *
 * ## 手順は「DB を消す（1 トランザクション）→ 画像ディレクトリを消す」
 *
 * プランとプロフィールは同時に消す（片方だけ消えると一覧の行が半端に残る）ので
 * `$transaction` で deleteMany 2 本をまとめる。画像は DB の外にあり、鍵（platformId +
 * externalId）だけで場所が決まるので、読んでおく行は要らない。**DB を先に消す**のは、
 * 一覧の唯一の真実を先に確定させるため。片付けが失敗しても DB は既に消えており、この画像は
 * 片付けに失敗しても孤児としてストレージ掃除で回収できるので、500 にせず警告ログだけにする。
 * 片付けは `Promise.allSettled` + `logger.warn` にとどめ 500 にしない（`routes/platforms.ts` と同じ流儀）。
 *
 * ## 決済は消さない
 *
 * 決済履歴は拡張がまとめて送り直すので消してもまた戻ってくる。しかも取り込み済みの決済を
 * 消すと、戻ってきたときに二重に取り込むおそれがある。片付けたいときは「取り込まない」を使う。
 * 同じ理由で `CollectedPayeeCreator`（覚えた対応）・Creator 本体・結んだ SubscriptionPlan も残す。
 *
 * 消すものが 1 行も無ければ 404（決済だけの人もここでは消せない）。
 */
const deleteSchema = z
  .object({
    platformId: z.number().int().positive(),
    // 決済の payee.externalId / プランの creator.externalId と同じ正規化（trim + NFC）
    externalId: shortTextField('externalId')
  })
  .strict();

/** 型の相互代入で、zod の本文と境界中立の要求の型（フロントが import する）の一致を固定する */
function assertSameType<A, B>(
  ..._ok: [A] extends [B] ? ([B] extends [A] ? [] : [never]) : [never]
): void {}
assertSameType<z.infer<typeof deleteSchema>, CreatorInboxDeleteRequest>();

export function registerCreatorsDeleteRoutes(router: Router, db: PrismaClient, dataDir: string) {
  router.post(
    '/inbox/creators/delete',
    asyncHandler(async (req, res) => {
      const parsed = deleteSchema.safeParse(req.body);
      if (!parsed.success) throw new HttpError(400, '指定が正しくありません');
      const { platformId, externalId } = parsed.data;

      const [plans, profiles] = await db.$transaction([
        db.collectedPlan.deleteMany({ where: { platformId, creatorExternalId: externalId } }),
        db.collectedCreatorProfile.deleteMany({
          where: { platformId, creatorExternalId: externalId }
        })
      ]);
      if (plans.count === 0 && profiles.count === 0) {
        throw new HttpError(404, '削除するプラン・プロフィールが見つかりません');
      }

      const cleanups = await Promise.allSettled([
        removeProfileImageDir(dataDir, platformId, externalId),
        removePlanImageDir(dataDir, platformId, externalId)
      ]);
      for (const r of cleanups) {
        if (r.status === 'rejected') {
          logger.warn('creatorsDelete', 'Failed to clean up inbox images', {
            platformId,
            externalId,
            error: String(r.reason)
          });
        }
      }

      res.json({
        plans: plans.count,
        profiles: profiles.count
      } satisfies CreatorInboxDeleteResponse);
    })
  );
}
