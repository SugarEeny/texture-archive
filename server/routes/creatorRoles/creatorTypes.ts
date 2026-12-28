import type { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { mapPrismaError } from '../../helpers/prismaErrorHandler';
import { assertCreatorTypeDeletable } from '../../helpers/creatorRoles/creatorTypeGuards';
import {
  CREATOR_TYPE_COUNT_INCLUDE,
  createCreatorTypeSchema,
  renameCreatorTypeSchema,
  toCreatorTypeDto
} from './schemas';

/**
 * 役割マスタ（CreatorType）の CRUD。管理画面 `/master/creator-types` が使う。
 *
 * 認可は writeGuard の既定（GET 以外は admin 限定）に任せ、ここにはガードを貼らない
 * （tagCategories と同じ）。API キーのスコープは `apiScopeRules.ts` の専用ルール
 * （id が文字列なので総称の `/${N}` に乗らない）。
 *
 * 役割の一覧は `/master-data` にも載るが、あちらは builtin / 件数を持たず順序も変えない。
 * 管理画面はこちらの GET を読む（取り込みダイアログ等の Select は従来どおり /master-data）。
 */
export function registerCreatorTypeRoutes(router: Router, db: PrismaClient) {
  router.get(
    '/creator-types',
    asyncHandler(async (_req, res) => {
      // 順序は /master-data と同じ投入順（orderBy を付けない）。役割 Select の並びと揃えるため
      const rows = await db.creatorType.findMany({ include: CREATOR_TYPE_COUNT_INCLUDE });
      res.json(rows.map(toCreatorTypeDto));
    })
  );

  router.post(
    '/creator-types',
    asyncHandler(async (req, res) => {
      const parsed = createCreatorTypeSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new HttpError(400, '役割の形式が正しくありません', {
          issues: parsed.error.issues
        });
      }
      try {
        const created = await db.creatorType.create({
          data: parsed.data,
          include: CREATOR_TYPE_COUNT_INCLUDE
        });
        res.status(201).json(toCreatorTypeDto(created));
      } catch (e) {
        // id（@id）と name（@unique）のどちらの衝突も P2002
        mapPrismaError(e, { duplicate: '同じ id または名前の役割が既に存在します' });
      }
    })
  );

  router.put(
    '/creator-types/:id',
    asyncHandler(async (req, res) => {
      const id = req.params.id as string;
      const parsed = renameCreatorTypeSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new HttpError(400, '役割の形式が正しくありません', {
          issues: parsed.error.issues
        });
      }
      const existing = await db.creatorType.findUnique({ where: { id }, select: { id: true } });
      if (!existing) {
        throw new HttpError(404, '役割が見つかりません');
      }
      try {
        // builtin でも改名は可（変えられないのは id だけ）
        const updated = await db.creatorType.update({
          where: { id },
          data: { name: parsed.data.name },
          include: CREATOR_TYPE_COUNT_INCLUDE
        });
        res.json(toCreatorTypeDto(updated));
      } catch (e) {
        mapPrismaError(e, { duplicate: '同名の役割が既に存在します' });
      }
    })
  );

  router.delete(
    '/creator-types/:id',
    asyncHandler(async (req, res) => {
      const id = req.params.id as string;
      const existing = await db.creatorType.findUnique({ where: { id }, select: { id: true } });
      if (!existing) {
        throw new HttpError(404, '役割が見つかりません');
      }
      // 必ず delete の前。ContentCreatorAssignment.creatorType は Cascade なので、
      // 抜けると作品の割当が黙って消える（creatorTypeGuards.ts 参照）
      await assertCreatorTypeDeletable(db, id);
      await db.creatorType.delete({ where: { id } });
      res.json({ success: true });
    })
  );
}
