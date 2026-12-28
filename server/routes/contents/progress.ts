import { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { resolvePageAnchor } from '../../helpers/bookmarkAnchor';
import { requireUserId } from '../../helpers/requestUser';
import { touchAccessedAt } from '../../helpers/touchAccessedAt';

export function createContentsProgressRouter(db: PrismaClient, dataDir: string = '') {
  const router = Router();

  router.put(
    '/contents/:id/progress',
    asyncHandler(async (req, res) => {
      const id = parseInt(req.params.id as string, 10);
      if (Number.isNaN(id)) throw new HttpError(400, 'Invalid id');
      const userId = requireUserId(req);

      const { page, isFinished, totalLength } = req.body ?? {};
      if (typeof page !== 'number' || !Number.isInteger(page) || page < 0) {
        throw new HttpError(400, 'Invalid page');
      }
      if (isFinished !== undefined && typeof isFinished !== 'boolean') {
        throw new HttpError(400, 'Invalid isFinished');
      }

      const content = await db.content.findUnique({
        where: { id },
        select: {
          id: true,
          deletedAt: true,
          contentTypeId: true,
          path: true,
          contentFiles: { select: { fileIndex: true, fileName: true, length: true } }
        }
      });
      if (!content || content.deletedAt) throw new HttpError(404, 'Content not found');

      const anchor = await resolvePageAnchor(content, page, dataDir);

      // image（1画像=1ファイル）の進捗は manga/cg と同様に作品全体で単一レコード（fileIndex=0）へ集約する。
      // resolvePageAnchor はページ別 fileIndex を返す（bookmark/annotation はページ単位で正しい）ため、
      // progress 用途に限りここで 0 へ寄せる。読み取り側（progressUtils / cardProgress）も fileIndex=0 前提。
      const progressFileIndex = content.contentTypeId === 'image' ? 0 : anchor.fileIndex;

      // novel の総文字数はクライアント初回デコード時に write-once で記録する
      // （既知の length は再計算・上書きしない。novel 以外の type では無視）
      const writes: Promise<unknown>[] = [];
      if (content.contentTypeId === 'novel' && Number.isInteger(totalLength) && totalLength > 0) {
        const file = content.contentFiles.find((f) => f.fileIndex === anchor.fileIndex);
        if (file && file.length === null) {
          writes.push(
            db.contentFile.update({
              where: { contentId_fileIndex: { contentId: id, fileIndex: anchor.fileIndex } },
              data: { length: totalLength }
            })
          );
        }
      }

      // 閲覧の痕跡を残す。accessedAt は元々メタデータ編集時にしか更新されておらず、
      // 「最終アクセス日」ソートとダッシュボードの「最近アクセスした作品」が実質「最終編集日」だった
      writes.push(touchAccessedAt(db, id));

      // length update と progress upsert は相互依存なしのため並列実行。
      // length update 失敗時は progress が書かれた上で 500 になるが、冪等 PUT でビューアがデバウンス再送するため許容
      const [progress] = await Promise.all([
        db.contentProgress.upsert({
          where: {
            userId_contentId_fileIndex: {
              userId,
              contentId: id,
              fileIndex: progressFileIndex
            }
          },
          create: {
            userId,
            contentId: id,
            fileIndex: progressFileIndex,
            position: page,
            isFinished: isFinished ?? false,
            filePath: anchor.filePath,
            fileName: anchor.fileName
          },
          update: {
            position: page,
            filePath: anchor.filePath,
            fileName: anchor.fileName,
            ...(isFinished !== undefined ? { isFinished } : {})
          }
        }),
        ...writes
      ]);

      res.json({
        contentId: progress.contentId,
        fileIndex: progress.fileIndex,
        position: progress.position,
        isFinished: progress.isFinished,
        updatedAt: progress.updatedAt.toISOString()
      });
    })
  );

  return router;
}
