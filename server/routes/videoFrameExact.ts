import { Router } from 'express';
import type { PrismaClient } from '../helpers/prismaClient';
import { asyncHandler } from '../helpers/asyncHandler';
import { HttpError } from '../helpers/HttpError';
import { resolveVideoFile } from '../helpers/video/videoSource';
import { extractExactFrame, type ExactFrameSide } from '../helpers/video/exactFrame';

/** 非負整数の文字列だけを通す（'1abc' 等の曖昧な値を拾わない） */
function parseNonNegInt(raw: unknown): number | null {
  if (typeof raw !== 'string' || !/^\d+$/.test(raw)) return null;
  const n = Number(raw);
  return Number.isSafeInteger(n) ? n : null;
}

/**
 * 動画の「時刻 t のコマ」を正確に返す（A-B 詳細調整モーダル用）。
 * 既存の `/video/frame` は pts ≥ t の最初のコマを返し 1 コマずれるので別に持つ。
 * ディスクには残さない。v はクライアントのキャッシュ鍵（URL を変えるだけで使わない）。
 */
export function createVideoFrameExactRouter(db: PrismaClient, dataDir: string): Router {
  const router = Router();

  router.get(
    '/contents/:id/video/frame/exact',
    asyncHandler(async (req, res) => {
      const id = parseInt(req.params.id as string, 10);
      if (Number.isNaN(id)) throw new HttpError(400, 'Invalid id');
      const t = parseNonNegInt(req.query.t);
      if (t === null) throw new HttpError(400, 'Invalid t (ms)');
      const side = req.query.side;
      if (side !== 'at' && side !== 'before') throw new HttpError(400, 'Invalid side');
      const fileIndex = req.query.fileIndex === undefined ? 0 : parseNonNegInt(req.query.fileIndex);
      if (fileIndex === null) throw new HttpError(400, 'Invalid fileIndex');

      const resolved = await resolveVideoFile(db, dataDir, id, fileIndex);
      const abort = new AbortController();
      res.on('close', () => {
        if (!res.writableFinished) abort.abort();
      });
      const jpeg = await extractExactFrame(
        resolved.absolutePath,
        t,
        side as ExactFrameSide,
        resolved.frameRate,
        abort.signal
      );
      if (!jpeg || jpeg.length === 0) throw new HttpError(404, 'Frame not found');
      res.setHeader('Content-Type', 'image/jpeg');
      res.setHeader('Cache-Control', 'private, max-age=86400');
      res.send(jpeg);
    })
  );

  return router;
}
