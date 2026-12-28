import * as fs from 'fs';
import * as path from 'path';
import { logger } from '../helpers/logger';
import type { PrismaClient } from '../helpers/prismaClient';
import { acceptCollectedFile } from '../helpers/inbox/files/acceptCollectedFile';
import { TUSD_UPLOAD_DIR_NAME } from '../helpers/tusInfo';
import { clearFileSetActivity } from '../helpers/inbox/files/uploadActivity';
import { serverEvents } from '../helpers/serverEvents/serverEventHub';
import type { InboxUploadTarget } from './tusdHookTarget';

/**
 * 採録の実体ファイル（`InboxUploadTarget`）を束へ組み込む処理。実処理は
 * `acceptCollectedFile` に委ね、ここは呼び出しと後始末（`.info` の削除・通信の記録の消去）
 * だけを担う。
 */

/** `.tusd_uploads/<uploadId>` 本体と `.info` を両方消す（ENOENT は無視） */
export async function cleanupTusdUpload(dataDir: string, uploadId: string): Promise<void> {
  const dir = path.join(dataDir, TUSD_UPLOAD_DIR_NAME);
  await Promise.all(
    [uploadId, `${uploadId}.info`].map((name) =>
      fs.promises.unlink(path.join(dir, name)).catch((err: NodeJS.ErrnoException) => {
        if (err.code !== 'ENOENT') throw err;
      })
    )
  );
}

/** `.info` サイドカーだけ消す（ENOENT は無視）。本体は `acceptCollectedFile` が処理済み */
async function removeInfoFile(dataDir: string, uploadId: string): Promise<void> {
  const infoPath = path.join(dataDir, TUSD_UPLOAD_DIR_NAME, `${uploadId}.info`);
  try {
    await fs.promises.unlink(infoPath);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err;
  }
}

/**
 * 処理中の uploadId。tusd の HTTP フックは既定でタイムアウト 15 秒・失敗時 3 回再送だが、
 * `acceptCollectedFile` は全体の SHA-256 を計算してから返るので、8 GiB 級の動画では 15 秒を
 * 超え、tusd が同じアップロードで再送してくる。再送のたびに並行して検証が走ると rename の競合
 * （ENOENT）が error ログに出るため、処理中の再送は何もせず 200 を返す。
 * 処理が終われば（成功・拒否・例外のいずれでも）外す。プロセス内のメモリだけで足りる
 * （再起動をまたぐ再送は、そもそも処理が途中で消えているので改めて処理してよい）
 */
const inFlightUploadIds = new Set<string>();

/** inbox 宛の実体ファイルを束へ組み込む。結果は info/warn に残す（実処理は acceptCollectedFile） */
export async function handleInboxTarget(
  db: PrismaClient,
  dataDir: string,
  target: InboxUploadTarget
): Promise<void> {
  if (inFlightUploadIds.has(target.uploadId)) {
    logger.info('inbox', 'tusd hook: upload is already being processed, ignored the resend', {
      uploadId: target.uploadId,
      setId: target.setId,
      index: target.index
    });
    return;
  }
  inFlightUploadIds.add(target.uploadId);
  try {
    await processInboxTarget(db, dataDir, target);
  } finally {
    inFlightUploadIds.delete(target.uploadId);
  }
}

async function processInboxTarget(
  db: PrismaClient,
  dataDir: string,
  target: InboxUploadTarget
): Promise<void> {
  const srcPath = path.join(dataDir, TUSD_UPLOAD_DIR_NAME, target.uploadId);
  const result = await acceptCollectedFile(db, dataDir, {
    setId: target.setId,
    index: target.index,
    srcPath
  });
  if (result.outcome === 'accepted') {
    logger.info('inbox', 'tusd hook: added a file to the file set', {
      setId: target.setId,
      index: target.index,
      completed: result.completed
    });
    // 束が complete になったら、以後この束は通信しない（進捗の記録も要らない）
    if (result.completed) {
      clearFileSetActivity(target.setId);
      // 採録の「作品ファイル」の件数が変わる。ファイルごとではなく束が揃ったときだけ 1 回
      serverEvents.publish('inbox');
    }
  } else {
    logger.warn('inbox', 'tusd hook: rejected a collected file', {
      setId: target.setId,
      index: target.index,
      reason: result.reason
    });
  }
  // srcPath（本体）は acceptCollectedFile が受け入れ/拒否のどちらでも処理済み。.info だけ後始末する
  await removeInfoFile(dataDir, target.uploadId);
}
