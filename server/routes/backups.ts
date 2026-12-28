import { Router, type Request } from 'express';
import { createReadStream, createWriteStream } from 'fs';
import fs from 'fs/promises';
import path from 'path';
import { randomUUID } from 'crypto';
import { pipeline } from 'stream/promises';
import { Transform } from 'stream';
import type { PrismaClient } from '../helpers/prismaClient';
import { asyncHandler } from '../helpers/asyncHandler';
import { HttpError } from '../helpers/HttpError';
import { createRequireAdmin } from '../helpers/auth';
import { logger } from '../helpers/logger';
import type { BackgroundTaskRegistry } from '../helpers/backgroundTasks/taskRegistry';
import { backupDirOf } from '../helpers/backup/importBackup';
import { validateBackupFile } from '../helpers/backup/validateBackupFile';
import {
  restoreDatabase,
  RestoreBusyError,
  RestoreRejectedError
} from '../helpers/backup/restoreDatabase';
import type { RestoreGate } from '../helpers/backup/restoreGate';
import type { BackupFileInfo, RestoreResult } from '../helpers/backup/backupDtoTypes';

/**
 * バックアップ（控え）の一覧・ダウンロード・検査・復元。
 *
 * 控えの置き場は `data/backups/`（CSV 取り込みと一括反映が取り込み前に自動で残す 20 世代）。
 * 手元のファイルからの復元は本文をそのまま `data/.staging/restore/` に受けて、検査・復元の後に
 * 必ず消す。**検査（inspect）は何も書かない**。復元の口は `restoreGate` の免除対象
 * （`isRestoreRequest`）なので、自分自身が in-flight に数えられて捌けなくなることはない。
 *
 * ファイル名は `ta-backup-YYYYMMDD-hhmmss.db` に限る。この形しか受けないので
 * `..` を含むパスは組み立てようがない（`path.basename` に頼らない）。
 */

const BACKUP_NAME_RE = /^ta-backup-\d{8}-\d{6}\.db$/;

/** 手元ファイルの上限。DB は数 MB 級だが、大きな蔵書でも収まるよう余裕を持たせる */
export const RESTORE_UPLOAD_MAX_BYTES = 1024 * 1024 * 1024;

export interface BackupsRouterDeps {
  db: PrismaClient;
  dataDir: string;
  /** 稼働中の DB ファイルの絶対パス（`server/index.ts` の `dbPath`） */
  dbPath: string;
  gate: RestoreGate;
  registry: BackgroundTaskRegistry;
  /** テスト用。省略時は `RESTORE_UPLOAD_MAX_BYTES` */
  uploadMaxBytes?: number;
}

export function createBackupsRouter(deps: BackupsRouterDeps) {
  const { db, dataDir, dbPath, gate, registry } = deps;
  const uploadMaxBytes = deps.uploadMaxBytes ?? RESTORE_UPLOAD_MAX_BYTES;
  const router = Router();

  // GET も admin 限定。createWriteGuard は GET を素通しするのでここで自分で塞ぐ
  // （パスを '/backups' に限定する理由は export.ts / users.ts と同じ）
  router.use('/backups', createRequireAdmin());

  router.get(
    '/backups',
    asyncHandler(async (_req, res) => {
      res.json({ backups: await listBackups(dataDir) });
    })
  );

  // `/backups/inspect` `/backups/restore` は固定パスなので `/:name` より前に置く
  router.post(
    '/backups/inspect',
    asyncHandler(async (req, res) => {
      res.json(
        await withUpload(req, dataDir, uploadMaxBytes, (file) => validateBackupFile(file, db))
      );
    })
  );

  router.post(
    '/backups/restore',
    asyncHandler(async (req, res) => {
      res.json(await withUpload(req, dataDir, uploadMaxBytes, (file) => runRestore(req, file)));
    })
  );

  router.get(
    '/backups/:name',
    asyncHandler(async (req, res) => {
      const file = await resolveBackupFile(dataDir, req.params.name);
      const { size } = await fs.stat(file);
      res.setHeader('Content-Type', 'application/octet-stream');
      res.setHeader('Content-Length', String(size));
      res.setHeader('Content-Disposition', `attachment; filename="${path.basename(file)}"`);
      // 全ユーザーの認証情報を含むため、誰が何を持ち出したかを残す（export.ts と同じ）
      logger.info('backup', 'Backup downloaded', {
        name: path.basename(file),
        userId: req.user?.id,
        username: req.user?.username,
        bytes: size
      });
      createReadStream(file).pipe(res);
    })
  );

  router.get(
    '/backups/:name/inspect',
    asyncHandler(async (req, res) => {
      const file = await resolveBackupFile(dataDir, req.params.name);
      res.json(await validateBackupFile(file, db));
    })
  );

  router.post(
    '/backups/:name/restore',
    asyncHandler(async (req, res) => {
      const file = await resolveBackupFile(dataDir, req.params.name);
      res.json(await runRestore(req, file));
    })
  );

  /** 検査で落ちたら 400（理由と details を載せる）、進行中の処理があれば 409 */
  async function runRestore(req: Request, candidatePath: string): Promise<RestoreResult> {
    const keepSession =
      req.session && req.user ? { id: req.session.id, userId: req.user.id } : undefined;
    try {
      return await restoreDatabase(
        { db, dataDir, dbPath, gate, registry },
        {
          candidatePath,
          keepSession
        }
      );
    } catch (err) {
      if (err instanceof RestoreRejectedError) {
        throw new HttpError(400, err.validation.reason, { details: err.validation.details });
      }
      if (err instanceof RestoreBusyError) throw new HttpError(409, err.message);
      throw err;
    }
  }

  return router;
}

/** 置き場が無ければ空。自分の命名のものだけを新しい順に（名前順がそのまま時刻順） */
async function listBackups(dataDir: string): Promise<BackupFileInfo[]> {
  const dir = backupDirOf(dataDir);
  let names: string[];
  try {
    names = await fs.readdir(dir);
  } catch {
    return [];
  }
  const mine = names
    .filter((n) => BACKUP_NAME_RE.test(n))
    .sort()
    .reverse();
  return Promise.all(
    mine.map(async (name) => {
      const st = await fs.stat(path.join(dir, name));
      return { name, bytes: st.size, createdAt: st.mtime.toISOString() };
    })
  );
}

/** 命名規則に合わなければ 400、無ければ 404。合格した名前だけでパスを組む */
async function resolveBackupFile(dataDir: string, raw: unknown): Promise<string> {
  if (typeof raw !== 'string' || !BACKUP_NAME_RE.test(raw)) {
    throw new HttpError(400, '控えのファイル名が正しくありません');
  }
  const file = path.join(backupDirOf(dataDir), raw);
  try {
    await fs.access(file);
  } catch {
    throw new HttpError(404, 'その控えはありません');
  }
  return file;
}

/**
 * 本文を一時ファイルに受けて `fn` に渡し、**どの経路でも必ず消す**。応答は `fn` の戻り値を
 * 消した後に返す（先に応答すると、画面が次の一覧を読む時点でまだ残っていることがある）。
 * 上限は宣言（Content-Length）と実際の両方で見る。chunked で宣言が無くても止まるように
 */
async function withUpload<T>(
  req: Request,
  dataDir: string,
  maxBytes: number,
  fn: (file: string) => Promise<T>
): Promise<T> {
  const declared = Number(req.headers['content-length'] ?? 0);
  if (declared > maxBytes) {
    throw new HttpError(413, 'ファイルが大きすぎます');
  }
  const dir = path.join(dataDir, '.staging', 'restore');
  await fs.mkdir(dir, { recursive: true });
  const file = path.join(dir, `${randomUUID()}.db`);
  try {
    const received = await receiveBody(req, file, maxBytes);
    if (received === 0) throw new HttpError(400, 'ファイルが空です');
    return await fn(file);
  } finally {
    await fs.rm(file, { force: true });
  }
}

/** 受け取ったバイト数を返す。上限を超えたら pipeline ごと壊して 413 */
async function receiveBody(req: Request, file: string, maxBytes: number): Promise<number> {
  let received = 0;
  const limiter = new Transform({
    transform(chunk: Buffer, _enc, callback) {
      received += chunk.length;
      if (received > maxBytes) {
        callback(new HttpError(413, 'ファイルが大きすぎます'));
        return;
      }
      callback(null, chunk);
    }
  });
  await pipeline(req, limiter, createWriteStream(file));
  return received;
}
