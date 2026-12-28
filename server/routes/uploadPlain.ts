import { Router } from 'express';
import * as fs from 'fs';
import path from 'path';
import { ensureDir } from '../helpers/storage';
import { HttpError } from '../helpers/HttpError';
import { logger } from '../helpers/logger';
import { asyncHandler } from '../helpers/asyncHandler';
import { evaluateUploadCreate, type UploadGateDeps } from '../helpers/uploads/uploadGate';
import { parseDecimalInt } from './inbox/uploadsShared';

/**
 * TUS を経由しない単一リクエストのアップロード。Safari の keep-alive 再利用に
 * 起因するストール（チャンク境界で頻発）を避けるため、ファイル全体を1本の
 * ストリームで .staging へ直接書き込む。finalize 以降の経路は upload.ts（TUS）と共通。
 * expectedSize（クライアントの実ファイルサイズ）がある場合は書き込み完了バイト数と照合し、
 * 不一致（途中切れ・欠損）なら 422 でファイルを削除する。
 *
 * 書き込む前に、TUS の作成（upload.ts）と同じ 1 ファイルの上限とディスクの空きを
 * Content-Length で確かめる。本文が Content-Length を超えることは Node の HTTP パーサーが
 * 許さないので、書き込み中に数え直す必要は無い。Content-Length の無い（chunked の）要求は
 * 大きさを先に確かめられないため 411 で断る。
 */
export function createUploadPlainRouter(dataDir: string, deps: Partial<UploadGateDeps> = {}) {
  const router = Router();

  router.post(
    '/upload-plain',
    asyncHandler(async (req, res, next) => {
      const { contentId, slotIndex, filename, expectedSize } = req.query;

      if (typeof contentId !== 'string' || !/^\d+$/.test(contentId)) {
        return next(new HttpError(400, 'contentId is required and must be numeric'));
      }
      if (typeof slotIndex !== 'string' || !/^\d+$/.test(slotIndex)) {
        return next(new HttpError(400, 'slotIndex is required and must be numeric'));
      }
      if (typeof filename !== 'string' || filename.length === 0) {
        return next(new HttpError(400, 'filename is required'));
      }
      if (
        expectedSize !== undefined &&
        (typeof expectedSize !== 'string' || !/^\d+$/.test(expectedSize))
      ) {
        return next(new HttpError(400, 'expectedSize must be numeric'));
      }

      const length = parseDecimalInt(req.headers['content-length']);
      if (length === null) {
        res.set('Connection', 'close');
        return next(new HttpError(411, 'Content-Length が必要です'));
      }
      const gate = await evaluateUploadCreate(dataDir, length, deps);
      if (!gate.ok) {
        // 読まずに断った本文が同じ接続に残らないよう、応答のあと接続を閉じる
        res.set('Connection', 'close');
        return next(new HttpError(gate.status, gate.message));
      }

      const safeFilename = path.basename(filename);
      const slotDir = path.join(dataDir, '.staging', contentId, `slot_${slotIndex}`);
      ensureDir(slotDir);
      const destPath = path.join(slotDir, safeFilename);

      const writeStream = fs.createWriteStream(destPath);
      req.pipe(writeStream);

      req.on('aborted', () => {
        writeStream.destroy();
        fs.unlink(destPath, () => {});
      });

      writeStream.on('finish', () => {
        if (expectedSize !== undefined && writeStream.bytesWritten !== Number(expectedSize)) {
          logger.warn('upload', 'Plain upload size mismatch (integrity check failed)', {
            destPath,
            expectedSize,
            actualSize: writeStream.bytesWritten
          });
          fs.unlink(destPath, () => {
            next(
              new HttpError(
                422,
                'アップロードしたファイルのサイズが一致しません。再度アップロードしてください'
              )
            );
          });
          return;
        }
        res.json({ success: true });
      });

      writeStream.on('error', (err) => {
        logger.error('upload', 'plain upload write error', err);
        next(new HttpError(500, 'アップロードに失敗しました'));
      });
    })
  );

  return router;
}
