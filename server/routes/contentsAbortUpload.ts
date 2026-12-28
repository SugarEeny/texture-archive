import { Router } from 'express';
import * as fs from 'fs';
import * as path from 'path';
import { asyncHandler } from '../helpers/asyncHandler';
import { HttpError } from '../helpers/HttpError';
import { logger } from '../helpers/logger';

async function removeTusUploadsForContent(tusUploadDir: string, contentId: number): Promise<void> {
  if (!fs.existsSync(tusUploadDir)) return;

  // tusd（v2）は <id> + <id>.info（JSON, MetaData は先頭大文字）で管理する
  const files = (await fs.promises.readdir(tusUploadDir)).filter((f) => f.endsWith('.info'));
  await Promise.all(
    files.map(async (infoFile) => {
      const infoPath = path.join(tusUploadDir, infoFile);
      // try/catch は各ファイル単位に閉じ込める（破損 JSON や unlink 失敗はその1件のみ warn でスキップし、他は続行）
      try {
        const info = JSON.parse(await fs.promises.readFile(infoPath, 'utf-8'));
        if (info?.MetaData?.contentId !== String(contentId)) return;

        const tusId = infoFile.slice(0, -5); // strip .info
        const chunkPath = path.join(tusUploadDir, tusId);
        if (fs.existsSync(chunkPath)) await fs.promises.unlink(chunkPath);
        await fs.promises.unlink(infoPath);
      } catch {
        logger.warn('abort-upload', `skipping unparseable tusd info file: ${infoFile}`);
      }
    })
  );
}

export function createContentsAbortUploadRouter(dataDir: string) {
  const router = Router();

  router.delete(
    '/contents/:id/abort-upload',
    asyncHandler(async (req, res) => {
      const id = parseInt(req.params.id as string, 10);
      if (isNaN(id)) throw new HttpError(400, 'Invalid content ID');

      const stagingDir = path.join(dataDir, '.staging', String(id));
      await fs.promises.rm(stagingDir, { recursive: true, force: true });

      await removeTusUploadsForContent(path.join(dataDir, '.tusd_uploads'), id);

      res.json({ success: true });
    })
  );

  return router;
}
