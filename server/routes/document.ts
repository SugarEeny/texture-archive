import { Router } from 'express';
import type { Request } from 'express';
import * as fs from 'fs';
import type { PrismaClient } from '../helpers/prismaClient';
import { asyncHandler } from '../helpers/asyncHandler';
import { HttpError } from '../helpers/HttpError';
import { streamFile } from '../helpers/streamFile';
import { resolveVideoFile } from '../helpers/video/videoSource';
import { documentMimeType } from '../helpers/document/documentSource';

function fileIndexOf(req: Request): number {
  const n = req.query.fileIndex != null ? parseInt(String(req.query.fileIndex), 10) : 0;
  return Number.isInteger(n) && n >= 0 ? n : 0;
}

/**
 * 文章ファイル（txt / epub）の Range 直配信ルーター。
 * resolveVideoFile はファイル種別非依存の解決ヘルパのためそのまま利用する。
 * デコード（文字コード判定）はクライアント側で行う。
 */
export function createDocumentRouter(db: PrismaClient, dataDir: string) {
  const router = Router();

  router.get(
    '/contents/:id/document/file',
    asyncHandler(async (req, res) => {
      const id = parseInt(req.params.id as string, 10);
      const resolved = await resolveVideoFile(db, dataDir, id, fileIndexOf(req));
      if (!fs.existsSync(resolved.absolutePath)) throw new HttpError(404, 'Document file missing');
      streamFile(req, res, resolved.absolutePath, documentMimeType(resolved.fileName));
    })
  );

  return router;
}
