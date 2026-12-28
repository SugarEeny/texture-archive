import fs from 'fs';
import path from 'path';
import type { Router } from 'express';
import { asyncHandler } from '../../helpers/asyncHandler';
import { HttpError } from '../../helpers/HttpError';
import { TUSD_UPLOAD_DIR_NAME } from '../../helpers/tusInfo';
import {
  markUploadStart,
  markUploadEnd,
  clearUploadRecord
} from '../../helpers/inbox/files/uploadActivity';
import { UPLOAD_ID_PATTERN, parseDecimalInt } from './uploadsShared';
import type { UploadsProxy } from './uploadsProxy';

/**
 * `HEAD/PATCH/DELETE /inbox/uploads/:uploadId`（再開・中断）。
 *
 * ## `.info` の inboxSetId で選別する
 * アップロード ID から作品用か inbox 用かを見分ける手がかりが無いため、
 * tusd の `.info` サイドカー（`MetaData.inboxSetId`）を読んで確かめる。
 * 無ければ 404 —「作品用のアップロードを inbox のキーで触らせない」ための唯一の関門
 */

interface InboxUploadMetadata {
  setId: number;
  index: number;
}

/**
 * `.tusd_uploads/<uploadId>.info` の MetaData から inboxSetId/inboxIndex を読む。
 * 無い・不正なら null（「作品用のアップロードを inbox のキーで触らせない」関門はそのまま）。
 * 通信の記録（`uploadActivity.ts`）にもこの setId/index をそのまま使う
 */
async function readInboxUploadMetadata(
  dataDir: string,
  uploadId: string
): Promise<InboxUploadMetadata | null> {
  const infoPath = path.join(dataDir, TUSD_UPLOAD_DIR_NAME, `${uploadId}.info`);
  try {
    const raw = await fs.promises.readFile(infoPath, 'utf-8');
    const parsed = JSON.parse(raw) as { MetaData?: Record<string, unknown> };
    const setId = parseDecimalInt(
      typeof parsed.MetaData?.inboxSetId === 'string' ? parsed.MetaData.inboxSetId : undefined
    );
    const index = parseDecimalInt(
      typeof parsed.MetaData?.inboxIndex === 'string' ? parsed.MetaData.inboxIndex : undefined
    );
    if (setId === null || index === null) return null;
    return { setId, index };
  } catch {
    return null;
  }
}

export function registerInboxUploadsResumeRoute(
  router: Router,
  dataDir: string,
  uploadsProxy: UploadsProxy
) {
  router.all(
    '/inbox/uploads/:uploadId',
    asyncHandler(async (req, res, next) => {
      const uploadId = req.params.uploadId;
      if (typeof uploadId !== 'string' || !UPLOAD_ID_PATTERN.test(uploadId)) {
        throw new HttpError(404, 'アップロードが見つかりません');
      }
      const metadata = await readInboxUploadMetadata(dataDir, uploadId);
      if (!metadata) throw new HttpError(404, 'アップロードが見つかりません');

      if (req.method === 'PATCH') {
        // 送信中はここから記録する。「リクエストの close（または finish）」の両方に掛けておき、
        // 正常終了（res の finish）・クライアント側の途中切断（req の close）のどちらでも
        // 確実に記録を終える（重複呼び出しは inFlight=false を上書きするだけで無害だが、
        // ended フラグで一応まとめる）
        markUploadStart(metadata.setId, uploadId, metadata.index);
        let ended = false;
        const end = () => {
          if (ended) return;
          ended = true;
          markUploadEnd(metadata.setId, uploadId);
        };
        res.once('finish', end);
        req.once('close', end);
      } else if (req.method === 'DELETE') {
        // 中断。この uploadId はもう追わない（束はまだ pending のままなので完了フックは来ない）
        clearUploadRecord(metadata.setId, uploadId);
      }

      uploadsProxy.handle(req, res, next);
    })
  );
}
