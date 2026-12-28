import { Router } from 'express';
import type { Request } from 'express';
import * as fs from 'fs';
import type { PrismaClient } from '../helpers/prismaClient';
import { asyncHandler } from '../helpers/asyncHandler';
import { HttpError } from '../helpers/HttpError';
import { streamFile } from '../helpers/streamFile';
import { resolveVideoFile } from '../helpers/video/videoSource';
import { audioMimeType } from '../helpers/audio/audioSource';

function fileIndexOf(req: Request): number {
  const n = req.query.fileIndex != null ? parseInt(String(req.query.fileIndex), 10) : 0;
  return Number.isInteger(n) && n >= 0 ? n : 0;
}

/**
 * 音声トラックの Range 直配信ルーター。
 * 動画と異なり playback 記述子/トランスコードは持たない（トラック切替の遅延回避）。
 * durationMs は一覧/詳細 API の ContentFile.length で供給済み。
 */
export function createAudioRouter(db: PrismaClient, dataDir: string) {
  const router = Router();

  router.get(
    '/contents/:id/audio/file',
    asyncHandler(async (req, res) => {
      const id = parseInt(req.params.id as string, 10);
      const resolved = await resolveVideoFile(db, dataDir, id, fileIndexOf(req));
      if (!fs.existsSync(resolved.absolutePath)) throw new HttpError(404, 'Audio file missing');
      streamFile(req, res, resolved.absolutePath, audioMimeType(resolved.fileName));
    })
  );

  return router;
}
