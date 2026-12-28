import { Router } from 'express';
import type { PrismaClient } from '../../helpers/prismaClient';
import type { TranscodeSessionManager } from '../../helpers/video/transcodeSession';
import { createStorageOverviewRouter } from './overview';
import { createStorageCleanupRouter } from './cleanup';

/**
 * ストレージ管理 API。
 * 各サブルータが自分のフルパス（/storage/...）を宣言するのでプレフィックスは付けない。
 */
export function createStorageRouter(
  db: PrismaClient,
  dataDir: string,
  transcoder: TranscodeSessionManager
) {
  const router = Router();
  router.use(createStorageOverviewRouter(db, dataDir));
  // 孤立判定は削除の直前に評価する必要があるため、集合そのものではなく取得関数を渡す
  router.use(createStorageCleanupRouter(db, dataDir, () => transcoder.listActiveDirs()));
  return router;
}
