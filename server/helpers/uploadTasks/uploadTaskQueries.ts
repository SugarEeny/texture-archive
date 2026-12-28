import { HttpError } from '../HttpError';
import type { PrismaClient } from '../prismaClient';
import { toUploadTaskDto, uploadTaskDtoInclude } from './uploadTaskDto';
import type { UploadTaskCounts, UploadTaskListResponse, UploadTaskResult } from './uploadTaskTypes';

export const ACTIVE_TASKS_LIMIT = 100;

interface ListOptions {
  /** 絞り込むユーザー。一般ユーザーは呼び出し側で自分に固定する */
  userId?: string;
}

/** 履歴のカーソル。finishedAt（ms）+ id を不透明な文字列にする */
export function encodeHistoryCursor(finishedAt: Date, id: string): string {
  return Buffer.from(JSON.stringify([finishedAt.getTime(), id])).toString('base64url');
}

export function decodeHistoryCursor(cursor: string): { finishedAt: Date; id: string } {
  try {
    const parsed: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (
      Array.isArray(parsed) &&
      parsed.length === 2 &&
      typeof parsed[0] === 'number' &&
      Number.isFinite(parsed[0]) &&
      typeof parsed[1] === 'string'
    ) {
      return { finishedAt: new Date(parsed[0]), id: parsed[1] };
    }
  } catch {
    // 下で 400 にする
  }
  throw new HttpError(400, 'cursor が不正です');
}

/** 履歴の結果別件数（result の絞り込みは反映しない。userId は反映する） */
export async function countHistoryByResult(
  db: PrismaClient,
  { userId }: ListOptions
): Promise<UploadTaskCounts> {
  const groups = await db.uploadTask.groupBy({
    by: ['status'],
    where: { finishedAt: { not: null }, ...(userId ? { userId } : {}) },
    _count: { _all: true }
  });
  const counts: UploadTaskCounts = { all: 0, completed: 0, failed: 0, cancelled: 0 };
  for (const g of groups) {
    if (g.status === 'completed' || g.status === 'failed' || g.status === 'cancelled') {
      counts[g.status] = g._count._all;
      counts.all += g._count._all;
    }
  }
  return counts;
}

/** 進行中（未終了）。新しい開始順で上限 100・ページングなし */
export async function listActiveUploadTasks(
  db: PrismaClient,
  { userId }: ListOptions = {}
): Promise<UploadTaskListResponse> {
  const where = { finishedAt: null, ...(userId ? { userId } : {}) };
  const [rows, total, counts] = await Promise.all([
    db.uploadTask.findMany({
      where,
      orderBy: [{ startedAt: 'desc' }, { id: 'desc' }],
      take: ACTIVE_TASKS_LIMIT,
      include: uploadTaskDtoInclude
    }),
    db.uploadTask.count({ where }),
    countHistoryByResult(db, { userId })
  ]);
  return { tasks: rows.map(toUploadTaskDto), nextCursor: null, counts, total };
}

/**
 * 履歴のキーセットページング。並びは finishedAt desc, id desc。
 * Prisma の cursor:{id} は並びが id でないと位置がずれるので使わず、where で比較する。
 */
export async function listHistoryUploadTasks(
  db: PrismaClient,
  opts: ListOptions & { result?: UploadTaskResult; cursor?: string; limit: number }
): Promise<UploadTaskListResponse> {
  const { userId, result = 'all', cursor, limit } = opts;
  const base = {
    finishedAt: { not: null },
    ...(userId ? { userId } : {}),
    ...(result === 'all' ? {} : { status: result })
  };
  const after = cursor ? decodeHistoryCursor(cursor) : null;
  const where = after
    ? {
        AND: [
          base,
          {
            OR: [
              { finishedAt: { lt: after.finishedAt } },
              { finishedAt: after.finishedAt, id: { lt: after.id } }
            ]
          }
        ]
      }
    : base;

  const [rows, counts] = await Promise.all([
    db.uploadTask.findMany({
      where,
      orderBy: [{ finishedAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      include: uploadTaskDtoInclude
    }),
    countHistoryByResult(db, { userId })
  ]);
  const page = rows.slice(0, limit);
  const last = page[page.length - 1];
  const nextCursor =
    rows.length > limit && last?.finishedAt ? encodeHistoryCursor(last.finishedAt, last.id) : null;
  return { tasks: page.map(toUploadTaskDto), nextCursor, counts, total: counts[result] };
}
