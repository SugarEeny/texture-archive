import type { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import { asyncHandler } from '../../helpers/asyncHandler';
import { removeFileSetDir } from '../../helpers/inbox/files/fileSetDisk';
import { HttpError } from '../../helpers/HttpError';
import { parseKindQuery } from '../../helpers/inbox/files/kindQuery';
import { parseCollectedId } from './collectedDto';

/**
 * `DELETE /inbox/collected/:id/pending-files` — 拡張が途中で諦めた束の後始末。
 * pending の束が無くても 204（冪等）
 */
export function registerPendingFilesDiscardRoute(
  router: Router,
  db: PrismaClient,
  dataDir: string
) {
  router.delete(
    '/inbox/collected/:id/pending-files',
    asyncHandler(async (req, res) => {
      const id = parseCollectedId(req.params.id);
      // 受信途中の束は kind ごとに最大 1 行ずつありうる。この口は「受信途中を全部やめる」
      // （今までの 1 束の挙動の自然な拡張）なので、その採録の pending を全て捨てる。
      // complete は触らない。kind を指定して 1 束だけ捨てる口は後続の段で足す
      // `?kind=` があればその kind の受信途中だけを捨てる（無ければ全 kind）。知らない kind は 400
      const kind = parseKindQuery(req.query.kind);
      if (kind === 'invalid') throw new HttpError(400, 'kind が正しくありません');
      const pendings =
        id === null
          ? []
          : await db.collectedFileSet.findMany({
              where: { collectedId: id, state: 'pending', ...(kind === null ? {} : { kind }) }
            });
      for (const pending of pendings) {
        await db.collectedFileSet.delete({ where: { id: pending.id } });
        await removeFileSetDir(dataDir, pending.id);
      }
      res.status(204).end();
    })
  );
}
