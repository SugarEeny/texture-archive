import type { FileMeta } from '../utils/fileUtils';
import { safeSetItem } from '../utils/safeLocalStorage';
import type { UploadJob, UploadStatus } from './UploadQueueContext';
import type { CollectedSlotFiles } from '../utils/collected/collectedTypes';

export const STORAGE_KEY = 'ta:uploadQueue';

export type SerializedFileSlot = {
  id: string;
  type: 'main' | 'variant';
  label: string;
  contentTypeId: string;
  maturityRatingId?: string;
  creators?: Array<{ id: number | null; name: string; roleId: string }>;
  tags?: Array<{ id: number | null; name: string; primaryParentTitle?: string | null }>;
  fileMetas: FileMeta[];
  /** 採録の作品ファイル（束）。全フィールドが JSON にできる値なので変換せずそのまま保存・復元する */
  collectedFiles?: CollectedSlotFiles;
};

export type SerializedJob = {
  id: string;
  contentId: number;
  contentTitle: string;
  fileSlots: SerializedFileSlot[];
  contentTypeId: string | null;
  mode: 'create' | 'edit';
  status: UploadStatus;
  progress: number;
  error: string | null;
  createdAt: string;
};

// リロード後は File オブジェクトが失われるため、これらのステータスは再選択待ちに変換する
const RESUME_NEEDED_STATUSES: UploadStatus[] = ['pending', 'uploading', 'paused', 'finalizing'];

export function serializeJobs(jobs: UploadJob[]): SerializedJob[] {
  return jobs.map((job) => ({
    id: job.id,
    contentId: job.contentId,
    contentTitle: job.contentTitle,
    contentTypeId: job.contentTypeId,
    mode: job.mode,
    status: job.status,
    progress: job.progress,
    error: job.error,
    createdAt: job.createdAt.toISOString(),
    fileSlots: job.fileSlots.map((slot) => ({
      id: slot.id,
      type: slot.type,
      label: slot.label,
      contentTypeId: slot.contentTypeId,
      maturityRatingId: slot.maturityRatingId,
      creators: slot.creators,
      tags: slot.tags,
      fileMetas: slot.files.map((f) => ({
        name: f.name,
        size: f.size,
        lastModified: f.lastModified,
        type: f.type
      })),
      collectedFiles: slot.collectedFiles
    }))
  }));
}

export function loadPersistedJobs(): UploadJob[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];

    const serialized: SerializedJob[] = JSON.parse(raw);

    return serialized.map((data) => ({
      id: data.id,
      contentId: data.contentId,
      contentTitle: data.contentTitle,
      contentTypeId: data.contentTypeId,
      mode: data.mode ?? 'create',
      status: RESUME_NEEDED_STATUSES.includes(data.status as UploadStatus)
        ? 'awaiting_resume'
        : (data.status as UploadStatus),
      progress: data.progress,
      error: data.error,
      createdAt: new Date(data.createdAt),
      fileSlots: data.fileSlots.map((slot) => ({
        id: slot.id,
        type: slot.type,
        files: [],
        label: slot.label,
        contentTypeId: slot.contentTypeId,
        maturityRatingId: slot.maturityRatingId,
        creators: slot.creators,
        tags: slot.tags,
        fileMetas: slot.fileMetas,
        collectedFiles: slot.collectedFiles
      }))
    }));
  } catch {
    return [];
  }
}

export function savePersistedJobs(jobs: UploadJob[]): void {
  // jobs 変更ごとの hot effect から呼ばれるため、quota 超過・プライベートモードで
  // throw して Provider ごと落ちないよう safeSetItem で保護する
  safeSetItem(STORAGE_KEY, JSON.stringify(serializeJobs(jobs)));
}
