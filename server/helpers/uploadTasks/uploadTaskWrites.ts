import { HttpError } from '../HttpError';
import { readAppSettings } from '../appSettings/store';
import type { PrismaClient } from '../prismaClient';
import { applyUploadTaskEvent } from './applyUploadTaskEvent';
import { invalidateBusyContents } from './busyContents';
import { summarizeUploadTaskSlots, type CreateUploadTaskInput } from './uploadTaskSchema';
import {
  ABANDONED_MESSAGE,
  SERVER_RESTARTED_MESSAGE,
  UPLOAD_TASK_ABANDON_MS,
  type UploadTaskEvent
} from './uploadTaskTypes';

const DAY_MS = 24 * 60 * 60 * 1000;

export interface UploadTaskActor {
  id: string;
  username: string;
}

/** 設定 > アップロードの保持日数。設定ファイルは呼ぶたびに読み直す（再起動なしで効かせる） */
export async function readTaskRetentionDays(dataDir: string): Promise<number> {
  return (await readAppSettings(dataDir)).uploads.taskHistoryRetentionDays;
}

/** 終わってから保持日数を過ぎた行を消す。未終了の行は finishedAt が null なので対象外 */
export async function purgeExpiredUploadTasks(
  db: PrismaClient,
  retentionDays: number,
  now: Date
): Promise<number> {
  const cutoff = new Date(now.getTime() - retentionDays * DAY_MS);
  const { count } = await db.uploadTask.deleteMany({ where: { finishedAt: { lt: cutoff } } });
  invalidateBusyContents();
  return count;
}

function isUniqueViolation(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: unknown }).code === 'P2002';
}

/**
 * 冪等な作成。同じ id・同じユーザーなら既存の行を返し（created=false）、他人の id なら 409。
 * ブラウザの再送や二重タブで同じジョブ id が来ても行は増えない。
 */
export async function createUploadTask(
  db: PrismaClient,
  actor: UploadTaskActor,
  input: CreateUploadTaskInput,
  opts: { retentionDays: number; now?: Date }
) {
  const now = opts.now ?? new Date();
  await purgeExpiredUploadTasks(db, opts.retentionDays, now);

  const existing = await db.uploadTask.findUnique({ where: { id: input.id } });
  if (existing) return resolveExisting(existing, actor);

  // 作品が消えていると FK で落ちるので、あるときだけ結ぶ（表示は titleSnapshot が持つ）
  const contentId = input.contentId
    ? ((await db.content.findUnique({ where: { id: input.contentId }, select: { id: true } }))
        ?.id ?? null)
    : null;
  const { fileCount, totalBytes } = summarizeUploadTaskSlots(input.slots, input.totalBytes);
  try {
    const task = await db.uploadTask.create({
      data: {
        id: input.id,
        userId: actor.id,
        usernameSnapshot: actor.username,
        contentId,
        titleSnapshot: input.title,
        contentTypeId: input.contentTypeId ?? null,
        mode: input.mode,
        status: 'queued',
        fileCount,
        totalBytes: BigInt(Math.round(totalBytes)),
        slotsJson: JSON.stringify(input.slots),
        startedAt: new Date(input.startedAt),
        heartbeatAt: now
      }
    });
    invalidateBusyContents();
    return { task, created: true };
  } catch (err) {
    if (!isUniqueViolation(err)) throw err;
    // 同時に来た同じ id。勝った側の行を見て同じ判定をする
    const raced = await db.uploadTask.findUnique({ where: { id: input.id } });
    if (!raced) throw err;
    return resolveExisting(raced, actor);
  }
}

function resolveExisting<T extends { userId: string | null }>(row: T, actor: UploadTaskActor) {
  if (row.userId !== actor.id) throw new HttpError(409, 'このアップロード ID は使われています');
  return { task: row, created: false };
}

export type ApplyEventResult =
  | { found: false }
  | { found: true; applied: boolean; task: NonNullable<Awaited<ReturnType<typeof readTask>>> };

function readTask(db: PrismaClient, id: string) {
  return db.uploadTask.findUnique({ where: { id } });
}

/**
 * イベントを状態遷移の純粋関数に通して書く。受け付けない遷移は書かず applied=false で返す
 * （ルートは 200）。`ownerUserId` を渡すと、他人の行は「無い」として扱う（存在を漏らさない）。
 * 書くときは読んだ時点の status を条件に入れ、同時に来た別イベントで古い判断を上書きしない。
 */
export async function applyUploadTaskEventById(
  db: PrismaClient,
  id: string,
  event: UploadTaskEvent,
  opts: { ownerUserId?: string; now?: Date } = {}
): Promise<ApplyEventResult> {
  const now = opts.now ?? new Date();
  const row = await readTask(db, id);
  if (!row || (opts.ownerUserId !== undefined && row.userId !== opts.ownerUserId)) {
    return { found: false };
  }
  const transition = applyUploadTaskEvent(row, event, now);
  if (transition.kind === 'ignored') return { found: true, applied: false, task: row };

  const { count } = await db.uploadTask.updateMany({
    where: { id, status: row.status },
    data: { ...transition.patch, heartbeatAt: now }
  });
  invalidateBusyContents();
  const task = (await readTask(db, id)) ?? row;
  return { found: true, applied: count > 0, task };
}

/** 放置の締め。heartbeat が 24 時間途絶えた未終了の行を failed（abandoned）にする */
export async function closeAbandonedUploadTasks(db: PrismaClient, now: Date): Promise<number> {
  const { count } = await db.uploadTask.updateMany({
    where: {
      finishedAt: null,
      heartbeatAt: { lt: new Date(now.getTime() - UPLOAD_TASK_ABANDON_MS) }
    },
    data: {
      status: 'failed',
      errorCode: 'abandoned',
      errorMessage: ABANDONED_MESSAGE,
      finishedAt: now
    }
  });
  invalidateBusyContents();
  return count;
}

/** 起動時: 前のプロセスで finalizing のまま消えた行は二度と進まないので全件 failed にする */
export async function closeFinalizingOnStartup(db: PrismaClient, now: Date): Promise<number> {
  const { count } = await db.uploadTask.updateMany({
    where: { status: 'finalizing' },
    data: {
      status: 'failed',
      errorCode: 'server_restarted',
      errorMessage: SERVER_RESTARTED_MESSAGE,
      finishedAt: now
    }
  });
  invalidateBusyContents();
  return count;
}
