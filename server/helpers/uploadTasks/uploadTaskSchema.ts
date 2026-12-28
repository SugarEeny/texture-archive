import { z } from 'zod';
import type { BookmarkCarryResult } from '../bookmarkCarry/bookmarkCarryTypes';
import {
  UPLOAD_TASK_MODES,
  UPLOAD_TASK_SLOT_FILES_LIMIT,
  type UploadTaskClientEvent,
  type UploadTaskSlot
} from './uploadTaskTypes';

/** スロットの内訳（フロントが送る形。files は 1 スロット 200 件まで） */
export const uploadTaskSlotSchema = z.object({
  type: z.enum(['main', 'variant']),
  label: z.string().nullable(),
  files: z
    .array(z.object({ name: z.string(), size: z.number().int().nonnegative() }))
    .max(UPLOAD_TASK_SLOT_FILES_LIMIT),
  omittedCount: z.number().int().nonnegative(),
  collected: z
    .object({
      kind: z.string(),
      fileCount: z.number().int().nonnegative(),
      totalBytes: z.number().nonnegative()
    })
    .optional()
});

const count = z.number().int().nonnegative();
const bookmarkCarryItemSchema = z.object({
  contentId: z.number().int(),
  bookmarkId: z.number().int(),
  kind: z.string(),
  fileIndex: z.number().int(),
  positionStart: z.number(),
  positionEnd: z.number().nullable(),
  comment: z.string().nullable(),
  outcome: z.enum(['keep', 'match', 'delete']),
  reason: z.enum([
    'kept',
    'same_name',
    'single_file',
    'hash',
    'hash_candidate',
    'no_counterpart',
    'hash_unmatched',
    'no_hash',
    'no_anchor'
  ])
});

/** 上げ直しのブックマーク付け替え結果（タスクの列 bookmarkResultJson の形） */
export const bookmarkCarryResultSchema = z.object({
  carried: z.object({ sameName: count, hash: count, singleFile: count }),
  deleted: count,
  deletedItems: z.array(bookmarkCarryItemSchema),
  carriedItems: z.array(bookmarkCarryItemSchema),
  others: z.object({ carried: count, deleted: count })
}) satisfies z.ZodType<BookmarkCarryResult>;

export const createUploadTaskSchema = z.object({
  id: z.uuid(),
  contentId: z.number().int().positive().nullable().optional(),
  title: z.string(),
  contentTypeId: z.string().nullable().optional(),
  mode: z.enum(UPLOAD_TASK_MODES),
  slots: z.array(uploadTaskSlotSchema),
  /** 先頭 200 件で切った分のサイズが落ちるので、分かっていれば合計を直接送れる */
  totalBytes: z.number().nonnegative().optional(),
  startedAt: z.iso.datetime()
});
export type CreateUploadTaskInput = z.infer<typeof createUploadTaskSchema>;

/** クライアントが申告できるイベントだけ（finalize_* はサーバーが発行する） */
export const uploadTaskEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('started') }),
  z.object({ type: z.literal('paused') }),
  z.object({ type: z.literal('resumed') }),
  z.object({ type: z.literal('progress'), progress: z.number().min(0).max(100) }),
  z.object({ type: z.literal('upload_failed'), message: z.string().max(1000).optional() }),
  z.object({ type: z.literal('already_imported'), message: z.string().max(1000).optional() }),
  z.object({ type: z.literal('retried') }),
  z.object({ type: z.literal('cancelled') }),
  z.object({ type: z.literal('heartbeat') })
]) satisfies z.ZodType<UploadTaskClientEvent>;

export const uploadTaskListQuerySchema = z.object({
  scope: z.enum(['active', 'history']).default('active'),
  result: z.enum(['all', 'completed', 'failed', 'cancelled']).default('all'),
  userId: z.string().min(1).optional(),
  cursor: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50)
});
export type UploadTaskListQuery = z.infer<typeof uploadTaskListQuerySchema>;

/** スロットから件数と合計バイト数を出す（切り捨てた分は omittedCount で件数だけ足す） */
export function summarizeUploadTaskSlots(
  slots: UploadTaskSlot[],
  totalBytesOverride?: number
): { fileCount: number; totalBytes: number } {
  let fileCount = 0;
  let totalBytes = 0;
  for (const s of slots) {
    fileCount += s.files.length + s.omittedCount;
    totalBytes += s.files.reduce((sum, f) => sum + f.size, 0);
    if (s.collected) {
      fileCount += s.collected.fileCount;
      totalBytes += s.collected.totalBytes;
    }
  }
  return { fileCount, totalBytes: totalBytesOverride ?? totalBytes };
}
