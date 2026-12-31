import { Router } from 'express';
import type { PrismaClient } from '../../../helpers/prismaClient';
import { asyncHandler } from '../../../helpers/asyncHandler';
import { HttpError } from '../../../helpers/HttpError';
import { createFinalizeRecorder } from '../../../helpers/uploadTasks/finalizeRecorder';
import { writeFinalizeEvent } from '../../../helpers/finalizeStream';
import type { FinalizeEmit } from '../../../helpers/finalizeStream';
import { prepareFinalize, runFinalize, type FinalizeSlotInput } from './runFinalize';

export function createContentsFinalizeRouter(db: PrismaClient, dataDir: string) {
  const router = Router();

  router.post(
    '/contents/:id/finalize',
    asyncHandler(async (req, res, next) => {
      const contentId = Number(req.params.id);
      const { slots: slotsFromBody, contentTypeId: ctFromBody, mainContentTypeId } = req.body;
      const contentTypeId: string | undefined = ctFromBody || mainContentTypeId;

      if (!slotsFromBody || !Array.isArray(slotsFromBody)) {
        throw new HttpError(400, 'slots array is required');
      }
      const slots: FinalizeSlotInput[] = slotsFromBody;

      const prepared = await prepareFinalize(db, dataDir, contentId, slots);

      // NDJSON ストリーム開始
      res.setHeader('Content-Type', 'application/x-ndjson');
      res.flushHeaders();

      // アップロードタスクの記録（任意）。記録の失敗は finalize を止めない（中で握る）
      const recorder = createFinalizeRecorder(db, {
        uploadTaskId: req.body.uploadTaskId,
        contentId,
        userId: req.user?.id
      });
      await recorder.start();

      const emit: FinalizeEmit = (event) => writeFinalizeEvent(res, event);

      try {
        const { variantIds, bookmarkCarry } = await runFinalize(prepared, {
          db,
          dataDir,
          slots,
          contentTypeId,
          selfUserId: req.user?.id ?? '',
          emit
        });
        // 結果をストリームへ書く前に DB へ（受け取った直後の再取得で古い状態を見せない）
        await recorder.succeed(bookmarkCarry);
        emit({ type: 'result', success: true, path: prepared.basePath, variantIds });
        res.end();
      } catch (err) {
        await recorder.fail(err instanceof Error ? err.message : String(err));
        if (!res.headersSent) {
          // ストリーム開始前のエラー（400 バリデーション等）は Express エラーミドルウェアへ
          return next(err);
        }
        const message = err instanceof Error ? err.message : String(err);
        emit({ type: 'result', success: false, error: message });
        res.end();
      }
    })
  );

  return router;
}
