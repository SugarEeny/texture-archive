import { Router } from 'express';
import { createReadStream } from 'fs';
import fs from 'fs/promises';
import os from 'os';
import path from 'path';
import type { PrismaClient } from '../helpers/prismaClient';
import { asyncHandler } from '../helpers/asyncHandler';
import { HttpError } from '../helpers/HttpError';
import { createRequireAdmin } from '../helpers/auth';
import { findExportKind } from '../helpers/exportKinds';
import { logger } from '../helpers/logger';

/**
 * 管理画面からのエクスポート。種目は `helpers/exportKinds.ts` の宣言で増やす。
 *
 * 生成物はサーバーに残さない。種目ごとに使い捨ての一時ディレクトリを作り、
 * 配信し終えたら丸ごと消す。**この後始末はここ1箇所に閉じ込める**
 * （種目ごとに書くと、増やすたびに削除漏れでディスクに溜まる経路が増える）。
 */
export function createExportRouter(db: PrismaClient, dataDir: string) {
  const router = Router();

  // GET も admin 限定。createWriteGuard は GET を素通しするのでここで自分で塞ぐ。
  // パスを '/export' に限定するのが要点（users.ts:61 と同じ理由で、
  // router.use(createRequireAdmin()) と書くと本ルータを素通りする他の /api まで 403 になる）
  router.use('/export', createRequireAdmin());

  router.get(
    '/export/:kind',
    asyncHandler(async (req, res) => {
      // Express 5 の型では params が string | string[] になり得るため文字列に絞ってから引く
      const requested = req.params.kind;
      const kind = typeof requested === 'string' ? findExportKind(requested) : undefined;
      if (!kind) throw new HttpError(404, '不明なエクスポート種別です');

      const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ta-export-'));
      const cleanup = () => {
        fs.rm(tmpDir, { recursive: true, force: true }).catch((err: unknown) => {
          logger.warn('export', 'Failed to remove temp dir', { tmpDir, err: String(err) });
        });
      };

      let filePath: string;
      try {
        filePath = await kind.produce(tmpDir, { db, dataDir }, new Date());
      } catch (err) {
        cleanup();
        throw err;
      }

      // 完走でもクライアント切断でも必ず発火する。ここに寄せておけば削除漏れが起きない
      res.on('close', cleanup);

      const { size } = await fs.stat(filePath);
      res.setHeader('Content-Type', kind.mime);
      res.setHeader('Content-Length', String(size));
      res.setHeader('Content-Disposition', `attachment; filename="${path.basename(filePath)}"`);

      // 全ユーザーの認証情報を含み得るため、誰が何を持ち出したかを残す
      logger.info('export', 'Export downloaded', {
        kind: kind.id,
        userId: req.user?.id,
        username: req.user?.username,
        bytes: size
      });

      createReadStream(filePath).pipe(res);
    })
  );

  return router;
}
