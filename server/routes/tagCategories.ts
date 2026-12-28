import { Router } from 'express';
import type { PrismaClient } from '../helpers/prismaClient';
import { asyncHandler } from '../helpers/asyncHandler';
import { HttpError } from '../helpers/HttpError';
import { mapPrismaError } from '../helpers/prismaErrorHandler';
import { tagVisibleWhere } from '../helpers/tagScope';
import { requireScope } from '../middleware/accessScope';
import { normalizeCategoryName } from '../helpers/masterCsv/tags/snapshot';

export function createTagCategoriesRouter(db: PrismaClient) {
  const router = Router();

  router.get(
    '/tag-categories',
    asyncHandler(async (req, res) => {
      const categories = await db.tagCategory.findMany({
        orderBy: { id: 'asc' },
        // 件数も見えるタグだけで数える（R18 タグの存在を件数から悟らせない）
        include: { _count: { select: { tags: { where: tagVisibleWhere(requireScope(req)) } } } }
      });
      res.json(categories.map((c) => ({ id: c.id, name: c.name, tagCount: c._count.tags })));
    })
  );

  router.post(
    '/tag-categories',
    asyncHandler(async (req, res) => {
      // CSV 側だけ正規化すると「同じ文字列・2つの書き手・2つの結果」になるので、
      // 画面からの作成・更新も同じ関数を通す（NFC。大小は畳まない）
      const name = normalizeCategoryName((req.body.name as string | undefined) ?? '');
      if (name === '') {
        throw new HttpError(400, 'カテゴリー名は必須です');
      }
      try {
        const cat = await db.tagCategory.create({ data: { name } });
        res.status(201).json({ id: cat.id, name: cat.name, tagCount: 0 });
      } catch (e) {
        mapPrismaError(e, { duplicate: '同名のカテゴリーが既に存在します' });
      }
    })
  );

  router.put(
    '/tag-categories/:id',
    asyncHandler(async (req, res) => {
      const id = parseInt(req.params.id as string);
      // CSV 側だけ正規化すると「同じ文字列・2つの書き手・2つの結果」になるので、
      // 画面からの作成・更新も同じ関数を通す（NFC。大小は畳まない）
      const name = normalizeCategoryName((req.body.name as string | undefined) ?? '');
      if (name === '') {
        throw new HttpError(400, 'カテゴリー名は必須です');
      }
      const existing = await db.tagCategory.findUnique({ where: { id } });
      if (!existing) {
        throw new HttpError(404, 'Category not found');
      }
      const updated = await db.tagCategory.update({ where: { id }, data: { name } });
      res.json({ id: updated.id, name: updated.name });
    })
  );

  router.delete(
    '/tag-categories/:id',
    asyncHandler(async (req, res) => {
      const id = parseInt(req.params.id as string);
      const existing = await db.tagCategory.findUnique({
        where: { id },
        include: { _count: { select: { tags: true } } }
      });
      if (!existing) {
        throw new HttpError(404, 'Category not found');
      }
      if (existing._count.tags > 0) {
        throw new HttpError(409, `${existing._count.tags}件のタグが紐づいているため削除できません`);
      }
      await db.tagCategory.delete({ where: { id } });
      res.json({ success: true });
    })
  );

  return router;
}
