import { Router } from 'express';
import { z } from 'zod';
import type { Prisma, PrismaClient } from '../../helpers/prismaClient';
import { resolveSeries } from '../../helpers/entityResolver';
import { purchaseOwnerCreateSchema } from '../../helpers/contents/purchaseOwner';
import {
  assertExternalIdNotTaken,
  attachContentDetails,
  createContentRow
} from '../../helpers/contents/createContent';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { invalidateTitleIndexCache } from '../../helpers/titleCarryover/titleIndexCache';
import { descriptionField, normalizeDescription } from './updateSchema';
import { releaseColumnsForCreate } from '../../helpers/contents/releaseColumns';
import {
  parseRelationBody,
  relationInputSchema
} from '../../helpers/contentRelations/relationSchema';
import { assertRelationsInsertable } from '../../helpers/contentRelations/relationWrite';

export function createContentsCreateRouter(db: PrismaClient) {
  const router = Router();

  router.post(
    '/contents',
    asyncHandler(async (req, res) => {
      const {
        title,
        label,
        contentTypeId: contentTypeIdFromBody,
        mainContentTypeId,
        maturityRatingId,
        platformId,
        externalId,
        url,
        releaseDate,
        releasedAt,
        description: descriptionFromBody,
        path: contentPath,
        score,
        volNumber,
        seriesId: seriesIdFromBody,
        seriesName: seriesNameFromBody,
        purchase,
        creators,
        tags
      } = req.body;

      if (!title) {
        throw new HttpError(400, 'title is required');
      }
      const parsedDescription = descriptionField.safeParse(descriptionFromBody);
      if (!parsedDescription.success) {
        throw new HttpError(400, 'description は文字列で指定してください（上限あり）');
      }
      // マスタ（シリーズ等）を作る前に弾く。後段で 400 にすると作ったマスタが残る
      const release = releaseColumnsForCreate({ releaseDate, releasedAt });

      const { subscription, socialMedia } = req.body;
      if (!purchase && !subscription && !socialMedia) {
        throw new HttpError(
          400,
          'purchase, subscription, socialMedia のいずれかを指定してください'
        );
      }

      // サークルか作者のどちらか 1 つ（排他）。マスタを作る前に弾く
      if (purchase !== undefined) {
        const parsedPurchase = purchaseOwnerCreateSchema.safeParse(purchase);
        if (!parsedPurchase.success) {
          throw new HttpError(
            400,
            parsedPurchase.error.issues[0]?.message ?? 'purchase の指定が不正です'
          );
        }
      }

      // 関連付けの不備も、マスタを作る前に弾く
      const relations = parseRelationBody(
        z.array(relationInputSchema, { message: 'relations は配列で指定してください' }),
        req.body.relations ?? []
      );
      await assertRelationsInsertable(db, relations);

      const resolvedContentTypeId = contentTypeIdFromBody || mainContentTypeId || null;
      const resolvedPlatformId: number | null = platformId || null;
      const resolvedExternalId: string | null =
        typeof externalId === 'string' ? externalId.trim() || null : null;

      // マスタを作る**前**に重複を弾く。resolveSeries は find-or-create なので、
      // 後段の 409 では作ったシリーズが巻き戻らず、ゴミだけが残る
      await assertExternalIdNotTaken(db, resolvedPlatformId, resolvedExternalId);

      const resolvedSeriesId =
        seriesIdFromBody != null
          ? seriesIdFromBody
          : await resolveSeries(seriesNameFromBody ? { name: seriesNameFromBody } : null, db);

      // 先読みをすり抜けた競合では、ここで複合 unique の P2002 が飛ぶ。素通しにすると
      // 500 になるので 409 へ落とす（後続の contentPurchase 等は包まない）
      const contentData: Prisma.ContentUncheckedCreateInput = {
        // NFC 正規化: NFD 入力（macOS ファイル名由来等）でも検索（NFC 正規化済み）とマッチさせる
        title: (title as string).normalize('NFC'),
        label: label ?? null,
        description: normalizeDescription(parsedDescription.data) ?? null,
        contentTypeId: resolvedContentTypeId,
        maturityRatingId: maturityRatingId || null,
        platformId: resolvedPlatformId,
        externalId: resolvedExternalId,
        url: typeof url === 'string' ? url.trim() || null : null,
        ...release,
        path: contentPath || null,
        score: score != null ? Number(score) : null,
        volNumber: volNumber != null ? Number(volNumber) : null,
        seriesId: resolvedSeriesId
      };
      const content = await db.$transaction((tx) => createContentRow(tx, contentData, relations));
      // 引き継ぎ候補のタイトル索引を捨てる。1巻を登録した直後に2巻を入力する使い方が
      // 主目的なので、TTL 任せにすると直前の巻が候補に出ない
      invalidateTitleIndexCache();

      await attachContentDetails(db, content.id, {
        purchase,
        subscription,
        socialMedia,
        creators,
        tags
      });

      res.status(201).json({ success: true, id: content.id });
    })
  );

  return router;
}
