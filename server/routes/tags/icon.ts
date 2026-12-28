import { Router } from 'express';
import { rawImageBody } from '../../helpers/rawImageBody';
import * as fs from 'fs';
import path from 'path';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { removeEntityIcons, saveEntityIcon } from '../../helpers/entityIcon';
import { findContentThumbnailFile } from '../../helpers/contentThumbnailFile';
import { removeIfEmpty } from '../../helpers/storage';
import { isContentVisible } from '../../helpers/contentScope';
import { requireScope } from '../../middleware/accessScope';

const KIND = 'tags';

/**
 * タグ画像の設定・差し替え・削除。画像は専用エンドポイントだけで扱う（PUT /tags/:id は iconPath を受けない）。
 * crud より**先に** `router.use` すること。
 */
export function createTagsIconRouter(db: PrismaClient, dataDir: string) {
  const router = Router();

  async function requireTag(raw: unknown): Promise<number> {
    const id = Number(raw);
    const tag = Number.isInteger(id)
      ? await db.tag.findUnique({ where: { id }, select: { id: true } })
      : null;
    if (!tag) throw new HttpError(404, 'タグが見つかりません');
    return id;
  }

  /**
   * アップロードとコピーの共通処理。順序が要: 新ファイルを書く → DB を更新する → 古いファイルを消す。
   * 先に古い方を消すと、DB 更新に失敗したとき DB が消えたファイルを指してしまう
   */
  async function applyIcon(id: number, data: Buffer): Promise<void> {
    const iconPath = await saveEntityIcon(dataDir, KIND, id, data);
    await db.tag.update({ where: { id }, data: { iconPath } });
    await removeEntityIcons(dataDir, KIND, id, { keep: iconPath });
  }

  router.post(
    '/tags/:id/icon',
    rawImageBody(),
    asyncHandler(async (req, res) => {
      const id = await requireTag(req.params.id);
      await applyIcon(id, req.body as Buffer);
      res.json({ success: true });
    })
  );

  // 作品のサムネイルをコピーして持つ（元の作品を消しても残る）
  router.post(
    '/tags/:id/icon/from-content',
    asyncHandler(async (req, res) => {
      const id = await requireTag(req.params.id);
      const contentId = (req.body as { contentId?: unknown } | undefined)?.contentId;
      if (typeof contentId !== 'number' || !Number.isInteger(contentId)) {
        throw new HttpError(400, 'contentId は整数で指定してください');
      }
      const content = await db.content.findUnique({
        where: { id: contentId },
        select: { deletedAt: true, parentContentId: true, maturityRatingId: true }
      });
      // 一覧に出ない作品（削除済み・バリアント子）と視聴制限で見えない作品は「無い」ものとして扱う
      if (
        !content ||
        content.deletedAt ||
        content.parentContentId !== null ||
        !isContentVisible(requireScope(req), content.maturityRatingId)
      ) {
        throw new HttpError(404, '作品が見つかりません');
      }
      const assigned = await db.contentTagAssignment.findUnique({
        where: { contentId_tagId: { contentId, tagId: id } },
        select: { tagId: true }
      });
      if (!assigned) throw new HttpError(400, 'この作品にはこのタグが付いていません');

      const thumbnailPath = await findContentThumbnailFile(db, dataDir, contentId);
      if (!thumbnailPath) throw new HttpError(404, 'サムネイルがありません');
      await applyIcon(id, await fs.promises.readFile(thumbnailPath));
      res.json({ success: true });
    })
  );

  router.delete(
    '/tags/:id/icon',
    asyncHandler(async (req, res) => {
      const id = await requireTag(req.params.id);
      // 未設定でも同じ結果になる（冪等）。ディレクトリはタグ画像専用なので空なら消す
      await db.tag.update({ where: { id }, data: { iconPath: null } });
      await removeEntityIcons(dataDir, KIND, id);
      await removeIfEmpty(path.join(dataDir, KIND, String(id)));
      res.json({ success: true });
    })
  );

  return router;
}
