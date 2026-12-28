import { Router } from 'express';
import { z } from 'zod';
import type { Prisma, PrismaClient } from '../../helpers/prismaClient';
import { resolveSeries, resolveCreator } from '../../helpers/entityResolver';
import {
  purchaseOwnerCreateSchema,
  resolvePurchaseOwner,
  type PurchaseOwner
} from '../../helpers/contents/purchaseOwner';
import { resolveUniqueTagIds } from '../../helpers/tagResolver';
import { addAuthorAssignmentIfMissing } from '../../helpers/syncAssignments';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { invalidateTitleIndexCache } from '../../helpers/titleCarryover/titleIndexCache';
import { mapPrismaError } from '../../helpers/prismaErrorHandler';
import { descriptionField, normalizeDescription } from './updateSchema';
import { releaseColumnsForCreate } from '../../helpers/contents/releaseColumns';
import {
  parseRelationBody,
  relationInputSchema
} from '../../helpers/contentRelations/relationSchema';
import {
  addRelation,
  assertRelationsInsertable
} from '../../helpers/contentRelations/relationWrite';
import type { RelationInput } from '../../helpers/contentRelations/types';

// 先読み（assertExternalIdNotTaken）と P2002 catch（createContentRow）の両方から使う。
// 同じ「作品IDが重複している」状況で、どちらを通ったかによって応答が変わってはならないので
// 文字列は 1 箇所にだけ持つ
const DUPLICATE_EXTERNAL_ID_MESSAGE = '同じプラットフォームに同じ作品IDの作品が既にあります';

/**
 * (platformId, externalId) が既存作品と衝突するなら、マスタを作る前に 409 で弾く。
 *
 * **これは正しさの根拠ではない。** check-then-act なので、同じ作品IDの POST が同時に来れば
 * すり抜ける窓がある。重複を最終的に止めるのは DB の複合 unique であり、その P2002 を 409 に
 * するのが createContentRow の catch。先読みはあくまで「よくある失敗を、シリーズ等の
 * マスタを作る前に安く弾く」ためのものなので、**先読みを足しても P2002 の catch は消せない**。
 * （resolveSeries は find-or-create で、後段が 409 で落ちても作ったシリーズは巻き戻らない。
 * 作品IDの重複はブラウザ拡張の再投函で日常的に起きるため、放置するとマスタがゴミで増える）
 *
 * - **どちらかが NULL なら引かない**: SQLite の複合 UNIQUE は NULL を互いに別物として扱うので
 *   制約がそもそも発火しない。ここで引くと、作品ID 未設定の作品同士を誤って弾いてしまう
 * - **論理削除（deletedAt）は除外しない**: 複合 unique は deletedAt を見ないのでゴミ箱の行とも
 *   衝突する。除外すると先読みを素通りして P2002 に落ち、同じ状況なのに経路が変わる
 */
async function assertExternalIdNotTaken(
  db: PrismaClient,
  platformId: number | null,
  externalId: string | null
) {
  if (platformId == null || externalId == null) return;
  const existing = await db.content.findFirst({
    where: { platformId, externalId },
    select: { id: true }
  });
  if (existing) {
    throw new HttpError(409, DUPLICATE_EXTERNAL_ID_MESSAGE);
  }
}

/**
 * Content 行と、指定された関連付けを作る。
 *
 * (platformId, externalId) の複合 unique に当たったときの P2002 を 409 へ落とすのが目的。
 * 後続の contentPurchase / 作者・タグの紐付けまで同じ try で包むと、それらの一意制約
 * まで「作品IDが重複」というメッセージにすり替わるので、ここは Content 行と関連付けだけに閉じる。
 *
 * 関連付けは同じトランザクションに入れる（検証後に相手が消えても、関連だけ欠けた作品を残さない）。
 * 関連付けの失敗は addRelation が HttpError にするので、ここの変換は通り抜ける。
 *
 * 先読みで弾き切れなかった競合を止める最後の砦でもある（assertExternalIdNotTaken 参照）。
 */
async function createContentRow(
  db: PrismaClient,
  data: Prisma.ContentUncheckedCreateInput,
  relations: RelationInput[]
) {
  try {
    return await db.$transaction(async (tx) => {
      const content = await tx.content.create({ data });
      for (const input of relations) await addRelation(tx, content.id, input);
      return content;
    });
  } catch (e) {
    mapPrismaError(e, {
      duplicate: DUPLICATE_EXTERNAL_ID_MESSAGE
    });
  }
}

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
      const content = await createContentRow(db, contentData, relations);
      // 引き継ぎ候補のタイトル索引を捨てる。1巻を登録した直後に2巻を入力する使い方が
      // 主目的なので、TTL 任せにすると直前の巻が候補に出ない
      invalidateTitleIndexCache();

      let purchaseOwner: PurchaseOwner | null = null;
      if (purchase) {
        const owner = await resolvePurchaseOwner(purchase, db);
        purchaseOwner = owner;
        await db.contentPurchase.create({ data: { contentId: content.id, ...owner } });
      }

      // 主著者ID収集（creators ループ後に重複チェック付きで追加するため）
      const autoAuthorIds: number[] = [];
      // 作者から買った作品は、その作者を主著者としてクレジットする（サブスクと同じ扱い）
      if (purchaseOwner?.authorId != null) autoAuthorIds.push(purchaseOwner.authorId);

      if (subscription?.authorName || subscription?.authorId) {
        const authorId = await resolveCreator(
          { id: subscription.authorId, name: subscription.authorName },
          db
        );
        if (authorId) {
          await db.contentSubscription.create({
            data: {
              contentId: content.id,
              authorId,
              planId: subscription.planId ?? null
            }
          });
          autoAuthorIds.push(authorId);
        }
      }

      if (socialMedia) {
        const socialMediaAuthorId = await resolveCreator(
          { id: socialMedia.authorId, name: socialMedia.authorName },
          db
        );
        await db.contentSocialMedia.create({
          data: {
            contentId: content.id,
            authorId: socialMediaAuthorId!
          }
        });
        if (socialMediaAuthorId) autoAuthorIds.push(socialMediaAuthorId);
      }

      if (creators && Array.isArray(creators)) {
        for (const creator of creators) {
          const creatorId = await resolveCreator(creator, db);
          if (creatorId && creator.roleId) {
            await db.contentCreatorAssignment.create({
              data: { contentId: content.id, creatorId, creatorTypeId: creator.roleId }
            });
          }
        }
      }

      // creators ループ後に主著者を追加（手動追加済みの場合は重複しない）
      for (const authorId of autoAuthorIds) {
        await addAuthorAssignmentIfMissing(content.id, authorId, db);
      }

      if (tags && Array.isArray(tags)) {
        // 別名は 1 入力 → N タグに解決されるため入力同士で ID が重複し得る。
        // 作ったばかりの content なので既存行は無く、重複を潰せば createMany で流し込める
        const tagIds = await resolveUniqueTagIds(tags, db);
        if (tagIds.length > 0) {
          await db.contentTagAssignment.createMany({
            data: tagIds.map((tagId) => ({ contentId: content.id, tagId }))
          });
        }
      }

      res.status(201).json({ success: true, id: content.id });
    })
  );

  return router;
}
