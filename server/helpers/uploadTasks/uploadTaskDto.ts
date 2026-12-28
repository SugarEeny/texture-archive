import { z } from 'zod';
import { bookmarkCarryResultSchema, uploadTaskSlotSchema } from './uploadTaskSchema';
import type { BookmarkCarryResult } from '../bookmarkCarry/bookmarkCarryTypes';
import type {
  UploadTaskDto,
  UploadTaskErrorCode,
  UploadTaskMode,
  UploadTaskSlot,
  UploadTaskStatus
} from './uploadTaskTypes';

/** DTO に要る列と関連だけ。Prisma の型を直接要求せずテストで組み立てやすくする */
export interface UploadTaskRow {
  id: string;
  userId: string | null;
  usernameSnapshot: string;
  user?: { username: string } | null;
  contentId: number | null;
  titleSnapshot: string;
  content?: { title: string; thumbnailPath: string | null } | null;
  contentTypeId: string | null;
  mode: string;
  status: string;
  progress: number;
  errorMessage: string | null;
  errorCode: string | null;
  fileCount: number;
  totalBytes: bigint;
  slotsJson: string;
  bookmarkResultJson?: string | null;
  startedAt: Date;
  heartbeatAt: Date;
  finishedAt: Date | null;
}

/** Prisma の include に渡す（DTO が live 値を引くのに要る分だけ） */
export const uploadTaskDtoInclude = {
  user: { select: { username: true } },
  content: { select: { title: true, thumbnailPath: true } }
} as const;

const slotsSchema = z.array(uploadTaskSlotSchema);

function parseSlots(json: string): UploadTaskSlot[] {
  try {
    const r = slotsSchema.safeParse(JSON.parse(json));
    return r.success ? r.data : [];
  } catch {
    return [];
  }
}

function parseBookmarkResult(json: string | null | undefined): BookmarkCarryResult | null {
  if (!json) return null;
  try {
    const r = bookmarkCarryResultSchema.safeParse(JSON.parse(json));
    return r.success ? r.data : null;
  } catch {
    return null;
  }
}

export function toUploadTaskDto(row: UploadTaskRow): UploadTaskDto {
  return {
    id: row.id,
    userId: row.userId,
    username: row.user?.username ?? row.usernameSnapshot,
    contentId: row.contentId,
    title: row.content?.title ?? row.titleSnapshot,
    thumbnailUrl:
      row.contentId !== null && row.content?.thumbnailPath
        ? `/api/media/${row.contentId}/thumbnail`
        : null,
    contentTypeId: row.contentTypeId,
    mode: row.mode as UploadTaskMode,
    status: row.status as UploadTaskStatus,
    progress: row.progress,
    errorMessage: row.errorMessage,
    errorCode: row.errorCode as UploadTaskErrorCode | null,
    fileCount: row.fileCount,
    totalBytes: Number(row.totalBytes),
    slots: parseSlots(row.slotsJson),
    bookmarkResult: parseBookmarkResult(row.bookmarkResultJson),
    startedAt: row.startedAt.toISOString(),
    heartbeatAt: row.heartbeatAt.toISOString(),
    finishedAt: row.finishedAt?.toISOString() ?? null
  };
}
