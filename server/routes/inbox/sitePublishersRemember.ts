import type { Router } from 'express';
import { z } from 'zod';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { logger } from '../../helpers/logger';
import type {
  SitePublisherRememberRequest,
  SitePublisherRememberResponse
} from '../../helpers/inbox/publisherProfiles/publisherProfileDtoTypes';
import { reflectProfilesForPublisher } from '../../helpers/inbox/publisherProfiles/reflectPublisherProfiles';
import { shortTextField } from '../../helpers/inbox/schemaFields';

/**
 * `POST /inbox/site-publishers/remember` — 「サイト上の ID → パブリッシャー」の対応表
 * （CollectedSitePublisher）を、取り込みダイアログで人が選んだ出版社から覚える（§21）。
 *
 * 人が確定する操作なので master:write（`/inbox/payee-creators/remember` と同じ枠）。
 * - 既に同じ対応があれば書かない（unchanged。反映も呼ばない）。違うパブリッシャーなら人の最新の選択で上書き（updated）
 * - 存在しない platform / publisher は 404（何も書かない）
 * - 書いたら、その Publisher に結ばれた受け皿のプロフィールを**コミット後に**反映する
 *   （アイコン・読みを空のときだけ埋める）。失敗しても成功を返す
 */
const bodySchema = z
  .object({
    platformId: z.number().int().positive(),
    // 採録の publisherExternalId / プロフィールの publisher.externalId と同じ正規化（trim + NFC）
    publisherExternalId: shortTextField('publisherExternalId'),
    publisherId: z.number().int().positive()
  })
  .strict();

/** 型の相互代入で、zod の本文と境界中立の要求の型（フロントが import する）の一致を固定する */
function assertSameType<A, B>(
  ..._ok: [A] extends [B] ? ([B] extends [A] ? [] : [never]) : [never]
): void {}
assertSameType<z.infer<typeof bodySchema>, SitePublisherRememberRequest>();

export function registerSitePublisherRememberRoutes(
  router: Router,
  db: PrismaClient,
  dataDir: string
) {
  router.post(
    '/inbox/site-publishers/remember',
    asyncHandler(async (req, res) => {
      const parsed = bodySchema.safeParse(req.body);
      if (!parsed.success) throw new HttpError(400, '指定が正しくありません');
      const { platformId, publisherExternalId, publisherId } = parsed.data;
      const key = { platformId_publisherExternalId: { platformId, publisherExternalId } };

      const [platform, publisher, existing] = await Promise.all([
        db.platform.findUnique({ where: { id: platformId }, select: { id: true } }),
        db.publisher.findUnique({ where: { id: publisherId }, select: { id: true } }),
        db.collectedSitePublisher.findUnique({ where: key, select: { publisherId: true } })
      ]);
      if (!platform) throw new HttpError(404, 'プラットフォームが見つかりません');
      if (!publisher) throw new HttpError(404, 'パブリッシャーが見つかりません');

      const result: SitePublisherRememberResponse = {
        outcome:
          existing === null
            ? 'created'
            : existing.publisherId === publisherId
              ? 'unchanged'
              : 'updated'
      };
      if (result.outcome !== 'unchanged') {
        await db.collectedSitePublisher.upsert({
          where: key,
          create: { platformId, publisherExternalId, publisherId },
          update: { publisherId }
        });
        try {
          await reflectProfilesForPublisher(db, dataDir, publisherId);
        } catch (err) {
          // 本物は throw しないが、対応は書けているので成功を返す
          logger.warn('inbox/sitePublishersRemember', 'Failed to apply the profile', {
            publisherId,
            error: String(err)
          });
        }
      }
      res.json(result);
    })
  );
}
