import fs from 'fs/promises';
import type { PrismaClient } from '../prismaClient';
import type { BackgroundTaskRegistry } from '../backgroundTasks/taskRegistry';
import { logger } from '../logger';
import { applySqlitePragmas } from '../sqlitePragma';
import { discardPendingTransfer } from '../../middleware/transferMeter';
import { createImportBackup, pruneBackupDir } from './importBackup';
import { validateBackupFile } from './validateBackupFile';
import { afterRestore } from './afterRestore';
import { reconcileMatchKeys } from '../reconcileMatchKeys';
import type { RestoreGate } from './restoreGate';
import { serverEvents } from '../serverEvents/serverEventHub';
import { SERVER_EVENT_NAMES } from '../serverEvents/serverEventTypes';
import type { BackupValidation, RestoreResult } from './backupDtoTypes';

/**
 * 稼働中の DB を控え（SQLite ファイル）で差し替える。**プロセスは止めない。**
 *
 * Prisma の adapter は「url を覚えたファクトリ」で、`$disconnect()` の後の最初のクエリで
 * `new Database(url)` を開き直す。だから `db` インスタンスを作り直さず、閉じている間に
 * ファイルだけ入れ替えれば、DI で配られた全ルートが次のクエリから新しい中身を見る。
 *
 * ## 隙間にクエリを漏らさない
 * 閉じている間に 1 本でもクエリが来ると better-sqlite3 は**空の DB を新規作成する**
 * （`fileMustExist` 未指定）。そこで①ゲートで `/api` を閉じて進行中を捌き切り、
 * ②`rename` で上書きして「ファイルが無い瞬間」を作らず、③差し替え後にもう一度
 * `$disconnect` して旧 inode を掴んだ接続が残っていても閉じる、の 3 段で守る。
 * 30 秒ごとの通信量 flush は pending が空なら DB を触らないので、捌けた後に捨てる。
 *
 * ## 進行中の処理は待たずに断る
 * バックグラウンドタスクは cancel しても即座には止まらず、finalize は止める手段が無い。
 * 復元は稀な手動操作なので「後でやり直す」で足りる（`RestoreBusyError` → 409）。
 */

/** 進行中のリクエストが捌けるのを待つ上限。finalize 等の長いものはこれを超えたら断る */
export const DRAIN_TIMEOUT_MS = 10_000;

export interface RestoreDeps {
  db: PrismaClient;
  dataDir: string;
  /** 稼働中の DB ファイルの絶対パス。dataDir の中とは限らない（dev は prisma/dev.db） */
  dbPath: string;
  gate: RestoreGate;
  registry: BackgroundTaskRegistry;
  drainTimeoutMs?: number;
  /**
   * 開いている SSE（GET /api/events）を閉じる。SSE は終わらないリクエストなので、
   * 畳まないと drain が時間切れになり復元が毎回 409 になる。既定は serverEvents.closeAll
   */
  closeEventStreams?: () => void;
  /**
   * 復元に成功した後に呼ぶ。中身が丸ごと入れ替わったので、全種類の合図を発信元なしで出し、
   * 再接続した画面に「新着あり」を出させる。既定は SERVER_EVENT_NAMES を全て publish
   */
  onRestored?: () => void;
}

export interface RestoreInput {
  /** 検査済みとは限らない。検査と実行の間にファイルが変わりうるので、ここでもう一度通す */
  candidatePath: string;
  /** 操作している本人のセッション。復元先に同じ user が居れば作り直す */
  keepSession?: { id: string; userId: string };
}

/** 進行中の処理があって断った（ルートは 409 にする） */
export class RestoreBusyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RestoreBusyError';
  }
}

/** 検査で落ちた（ルートは 400 にする） */
export class RestoreRejectedError extends Error {
  constructor(readonly validation: Extract<BackupValidation, { ok: false }>) {
    super(validation.reason);
    this.name = 'RestoreRejectedError';
  }
}

function publishAllServerEvents(): void {
  for (const name of SERVER_EVENT_NAMES) serverEvents.publish(name);
}

type SessionRow = NonNullable<Awaited<ReturnType<PrismaClient['session']['findUnique']>>>;

export async function restoreDatabase(
  deps: RestoreDeps,
  input: RestoreInput
): Promise<RestoreResult> {
  const { db, dataDir, dbPath, gate, registry } = deps;

  const validation = await validateBackupFile(input.candidatePath, db);
  if (!validation.ok) throw new RestoreRejectedError(validation);

  if (registry.list().some((t) => t.status === 'running')) {
    throw new RestoreBusyError(
      'バックグラウンドタスクが走っています。終わってからやり直してください'
    );
  }
  // 閉じられなかった＝別の復元が進行中。自分が閉じたのではないので finally でも開けない
  if (!gate.close()) {
    throw new RestoreBusyError('別の復元が進行中です');
  }

  try {
    // gate が閉じた後（新しい接続は 503 で断られる）・drain の前に、残っている SSE を畳む
    (deps.closeEventStreams ?? (() => serverEvents.closeAll()))();
    if (!(await gate.drain(deps.drainTimeoutMs ?? DRAIN_TIMEOUT_MS))) {
      throw new RestoreBusyError('進行中の処理があります。しばらく待ってからやり直してください');
    }

    // 控えを取る前に読む。復元先には無い行なので、後から読み直せない
    const session = input.keepSession
      ? await db.session.findUnique({ where: { id: input.keepSession.id } })
      : null;

    // 復元直前の控え。これが取れなければ上書きしない（控えなしで書き換えるのが最悪）
    const safetyBackup = await createImportBackup(db, dataDir);

    try {
      await swapDatabaseFile(db, dbPath, input.candidatePath);
      const sessionKept = await recreateSession(db, session, input.keepSession);
      await afterRestore(dataDir);
      await reconcileAfterRestore(db);
      logger.info('backup', 'Database restored', {
        from: input.candidatePath,
        safetyBackup,
        sessionKept
      });
      (deps.onRestored ?? publishAllServerEvents)();
      return { safetyBackup, sessionKept, summary: validation.summary };
    } catch (err) {
      // ここで落ちると DB が中途半端になりうる。人が手で戻せるように直前の控えの名前を残す
      logger.error(
        'backup',
        'Database restore failed. Restore manually from the safety backup',
        err,
        {
          safetyBackup,
          dbPath
        }
      );
      throw err;
    } finally {
      await pruneBackupDir(dataDir);
    }
  } finally {
    gate.open();
  }
}

/**
 * 接続を閉じ、ファイルを入れ替え、開き直す。
 *
 * 候補は `dbPath` と同じディレクトリの一時名へコピーしてから `rename` する
 * （同じディレクトリ内なら rename はアトミックで、ファイルが無い瞬間ができない。
 * 候補そのものは動かさず、`data/backups/` の世代を減らさない）。
 * `VACUUM INTO` の出力は delete モードなので、開き直しは `applySqlitePragmas` に
 * 任せて WAL へ戻す（journal_mode はファイルに永続する）。
 */
async function swapDatabaseFile(
  db: PrismaClient,
  dbPath: string,
  candidatePath: string
): Promise<void> {
  const tmp = `${dbPath}.restore-tmp`;
  await fs.copyFile(candidatePath, tmp);

  discardPendingTransfer();
  // 閉じる前に WAL を本体へ畳む。閉じれば SQLite が -wal / -shm を消す
  await db.$queryRawUnsafe('PRAGMA wal_checkpoint(TRUNCATE)');
  await db.$disconnect();

  await fs.rename(tmp, dbPath);
  // 万一残っていても、古い WAL を新しいファイルに当てない
  await fs.rm(`${dbPath}-wal`, { force: true });
  await fs.rm(`${dbPath}-shm`, { force: true });
  // 隙間に旧 inode を掴んだ接続があれば閉じる（切断済みなら無害）
  await db.$disconnect();

  await applySqlitePragmas(db);
}

/**
 * 操作者のセッション行を復元先へ作り直す。**同じ user id が復元先に居る時だけ**
 * （居ないのに作ると存在しないユーザーで認証が通る）。
 */
async function recreateSession(
  db: PrismaClient,
  session: SessionRow | null,
  keep: RestoreInput['keepSession']
): Promise<boolean> {
  if (!session || !keep || session.userId !== keep.userId) return false;
  const user = await db.user.findUnique({ where: { id: keep.userId }, select: { id: true } });
  if (!user) return false;
  const data = {
    userId: session.userId,
    expiresAt: session.expiresAt,
    createdAt: session.createdAt,
    lastAccessedAt: session.lastAccessedAt,
    userAgent: session.userAgent,
    ip: session.ip
  };
  await db.session.upsert({
    where: { id: session.id },
    create: { id: session.id, ...data },
    update: data
  });
  return true;
}

/**
 * 控えが照合キーの無い（または古い定義の）世代でも、復元後に検索が効くよう埋め戻す。
 * 失敗しても復元自体は成功しているので、ログだけ残して続ける（次回起動時にも直る）。
 */
async function reconcileAfterRestore(db: PrismaClient): Promise<void> {
  try {
    const fixed = await reconcileMatchKeys(db);
    if (fixed > 0) logger.info('backup', 'Backfilled match keys after restore', { fixed });
  } catch (err) {
    logger.error('backup', 'Failed to backfill match keys after restore', err);
  }
}
