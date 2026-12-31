import type { Router } from 'express';
import { z } from 'zod';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { linkAndReflectAccounts } from '../../helpers/inbox/accounts/linkAccounts';
import {
  reflectPlansAfterImport,
  reflectProfilesAfterImport
} from '../../helpers/inbox/payments/importProposal';
import type {
  PayeeCreatorRememberRequest,
  PayeeCreatorRememberResponse
} from '../../helpers/inbox/payments/paymentDtoTypes';
import { shortTextField } from '../../helpers/inbox/schemaFields';

/**
 * `POST /inbox/payee-creators/remember` — 「サイト上の ID → クリエイター」の対応表
 * （CollectedPayeeCreator）を、取り込みダイアログで人が選んだ作者から覚える。
 *
 * 決済の確定（`/payments/import`）と同じく**人が確定する操作**なので master:write。
 * - 既に同じ対応があれば書かない（unchanged）。違うクリエイターなら人の最新の選択で上書き（updated）
 * - 存在しない platform / creator は 404（何も書かない）
 * - 書いたらプランの反映（結んだプランへ受け皿の画像をバナーとして写すところまで）を**コミット後に別トランザクションで**呼び、続けてプロフィール（§20）の反映も呼ぶ。
 *   どちらも失敗しても成功を返す
 */
const bodySchema = z
  .object({
    platformId: z.number().int().positive(),
    // 決済の payee.externalId / 採録の primaryCreatorExternalId と同じ正規化（trim + NFC）
    payeeExternalId: shortTextField('payeeExternalId'),
    creatorId: z.number().int().positive()
  })
  .strict();

/** 型の相互代入で、zod の本文と境界中立の要求の型（フロントが import する）の一致を固定する */
function assertSameType<A, B>(
  ..._ok: [A] extends [B] ? ([B] extends [A] ? [] : [never]) : [never]
): void {}
assertSameType<z.infer<typeof bodySchema>, PayeeCreatorRememberRequest>();

export function registerPayeeCreatorRememberRoutes(
  router: Router,
  db: PrismaClient,
  dataDir: string
) {
  router.post(
    '/inbox/payee-creators/remember',
    asyncHandler(async (req, res) => {
      const parsed = bodySchema.safeParse(req.body);
      if (!parsed.success) throw new HttpError(400, '指定が正しくありません');
      const { platformId, payeeExternalId, creatorId } = parsed.data;

      const [platform, creator, existing] = await Promise.all([
        db.platform.findUnique({ where: { id: platformId }, select: { id: true } }),
        db.creator.findUnique({ where: { id: creatorId }, select: { id: true } }),
        db.collectedPayeeCreator.findUnique({
          where: { platformId_payeeExternalId: { platformId, payeeExternalId } },
          select: { creatorId: true }
        })
      ]);
      if (!platform) throw new HttpError(404, 'プラットフォームが見つかりません');
      if (!creator) throw new HttpError(404, 'クリエイターが見つかりません');

      const result: PayeeCreatorRememberResponse = {
        outcome:
          existing === null ? 'created' : existing.creatorId === creatorId ? 'unchanged' : 'updated'
      };
      if (result.outcome !== 'unchanged') {
        await db.collectedPayeeCreator.upsert({
          where: { platformId_payeeExternalId: { platformId, payeeExternalId } },
          create: { platformId, payeeExternalId, creatorId },
          update: { creatorId }
        });
        await reflectPlansAfterImport(db, dataDir, creatorId);
        await reflectProfilesAfterImport(db, dataDir, creatorId);
        await linkAndReflectAccounts(db, dataDir);
      }
      res.json(result);
    })
  );
}
