import { Router, type Request } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { invalidateTitleIndexCache } from '../../helpers/titleCarryover/titleIndexCache';
import { purgeContentFiles } from '../../helpers/contentPurge';
import { withMaturity } from '../../helpers/contentScope';
import { assertNoBorrowers } from '../../helpers/duplicates/lenderGuard';
import { assertNotUploading } from '../../helpers/uploadTasks/uploadingGuard';
import { requireScope } from '../../middleware/accessScope';

/**
 * 一括系ルート（batch-*）が対象にしてよい id を解決する。
 *
 * これらは id 集合を**ボディ**で受けるため、パスベースの単品ガード（/contents/:id）を
 * 構造的にすり抜ける。現状 writeGuard により admin 限定だが、書き込み権限モデルが
 * 変わった時に穴が開かないよう、ここでも可視 id に絞る。
 *
 * ids が空・非配列なら 400。可視 id が 0 件なら空配列（呼び出し側は何もせず成功を返す）。
 */
async function resolveVisibleIds(db: PrismaClient, req: Request): Promise<number[]> {
  const { ids } = req.body;
  if (!ids || !Array.isArray(ids) || ids.length === 0) {
    throw new HttpError(400, 'No IDs provided');
  }
  const visible = await db.content.findMany({
    where: withMaturity({ id: { in: ids } }, requireScope(req)),
    select: { id: true }
  });
  return visible.map((c) => c.id);
}

export function createContentsDeleteRouter(db: PrismaClient, dataDir: string) {
  const router = Router();

  router.delete(
    '/contents/:id/permanent',
    asyncHandler(async (req, res) => {
      const id = parseInt(req.params.id as string, 10);
      const content = await db.content.findUnique({ where: { id } });
      if (!content) throw new HttpError(404, 'Content not found');
      // ファイル実体を貸している作品は消せない。FK の Restrict でも止まるが、
      // どの作品に参照されているかを返せるようここで先に弾く
      await assertNoBorrowers(db, [id]);
      await assertNotUploading(db, [id]);

      await purgeContentFiles(db, dataDir, content);
      await db.content.delete({ where: { id } });
      // 削除・ゴミ箱移動・復元はいずれも索引の母集合（deletedAt: null）を動かす
      invalidateTitleIndexCache();
      res.json({ success: true });
    })
  );

  router.delete(
    '/contents/:id',
    asyncHandler(async (req, res) => {
      const id = parseInt(req.params.id as string, 10);
      // 論理削除は FK では止まらないので、ここのガードが本体になる
      await assertNoBorrowers(db, [id]);
      await assertNotUploading(db, [id]);
      await db.content.updateMany({
        where: { OR: [{ id }, { parentContentId: id }] },
        data: { deletedAt: new Date() }
      });
      // 削除・ゴミ箱移動・復元はいずれも索引の母集合（deletedAt: null）を動かす
      invalidateTitleIndexCache();
      res.json({ success: true });
    })
  );

  router.post(
    '/contents/batch-delete',
    asyncHandler(async (req, res) => {
      const visibleIds = await resolveVisibleIds(db, req);
      // 1 件でも貸し元が混ざったら全体を拒否する。undo の無い操作を
      // 一部だけ実行するのが最悪なので、可視性による黙った絞り込みとは扱いを変える
      await assertNoBorrowers(db, visibleIds);
      await assertNotUploading(db, visibleIds);
      if (visibleIds.length > 0) {
        await db.content.updateMany({
          where: { OR: [{ id: { in: visibleIds } }, { parentContentId: { in: visibleIds } }] },
          data: { deletedAt: new Date() }
        });
      }
      // 削除・ゴミ箱移動・復元はいずれも索引の母集合（deletedAt: null）を動かす
      invalidateTitleIndexCache();
      res.json({ success: true });
    })
  );

  router.post(
    '/contents/batch-permanent',
    asyncHandler(async (req, res) => {
      const visibleIds = await resolveVisibleIds(db, req);
      await assertNoBorrowers(db, visibleIds);
      await assertNotUploading(db, visibleIds);
      if (visibleIds.length > 0) {
        const targets = await db.content.findMany({
          where: { id: { in: visibleIds } },
          select: { id: true, path: true, parentContentId: true }
        });
        // ファイル削除は I/O が支配的で相互に独立しているため並列で走らせる
        await Promise.all(targets.map((t) => purgeContentFiles(db, dataDir, t)));
        // 子バリアントの DB 行は cascade で消える
        await db.content.deleteMany({ where: { id: { in: visibleIds } } });
      }
      // 削除・ゴミ箱移動・復元はいずれも索引の母集合（deletedAt: null）を動かす
      invalidateTitleIndexCache();
      res.json({ success: true });
    })
  );

  router.post(
    '/contents/batch-restore',
    asyncHandler(async (req, res) => {
      const visibleIds = await resolveVisibleIds(db, req);
      if (visibleIds.length > 0) {
        await db.content.updateMany({
          where: { OR: [{ id: { in: visibleIds } }, { parentContentId: { in: visibleIds } }] },
          data: { deletedAt: null }
        });
      }
      // 削除・ゴミ箱移動・復元はいずれも索引の母集合（deletedAt: null）を動かす
      invalidateTitleIndexCache();
      res.json({ success: true });
    })
  );

  router.put(
    '/contents/:id/restore',
    asyncHandler(async (req, res) => {
      const id = parseInt(req.params.id as string, 10);
      await db.content.updateMany({
        where: { OR: [{ id }, { parentContentId: id }] },
        data: { deletedAt: null }
      });
      // 削除・ゴミ箱移動・復元はいずれも索引の母集合（deletedAt: null）を動かす
      invalidateTitleIndexCache();
      res.json({ success: true });
    })
  );

  return router;
}
