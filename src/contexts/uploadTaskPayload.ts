import type { UploadJob } from './uploadQueueJobs';
import type { FileSlot } from '../utils/fileUtils';
import type { CreateUploadTaskInput } from '../services/api/uploadTasksApi';
import {
  UPLOAD_TASK_SLOT_FILES_LIMIT,
  type UploadTaskSlot
} from '../../server/helpers/uploadTasks/uploadTaskTypes';

interface SlotSummary {
  slot: UploadTaskSlot;
  /** 200 件で切る前の全ファイルの合計（サーバーが先頭 200 件だけでは合計を出せない） */
  bytes: number;
}

/** File（通常）か fileMetas（リロード後の再開）のどちらかから名前とサイズを取る */
function listFiles(s: FileSlot): Array<{ name: string; size: number }> {
  if (s.files.length > 0) return s.files.map((f) => ({ name: f.name, size: f.size }));
  return (s.fileMetas ?? []).map((m) => ({ name: m.name, size: m.size }));
}

function summarizeSlot(s: FileSlot): SlotSummary {
  const all = listFiles(s);
  const kept = all.slice(0, UPLOAD_TASK_SLOT_FILES_LIMIT);
  const slot: UploadTaskSlot = {
    type: s.type,
    label: s.label || null,
    files: kept,
    omittedCount: all.length - kept.length,
    ...(s.collectedFiles
      ? {
          collected: {
            kind: s.collectedFiles.kind,
            fileCount: s.collectedFiles.fileCount,
            totalBytes: s.collectedFiles.totalBytes
          }
        }
      : {})
  };
  const bytes = all.reduce((sum, f) => sum + f.size, 0) + (s.collectedFiles?.totalBytes ?? 0);
  return { slot, bytes };
}

/** ジョブのスロットを記録用の内訳にする（1 スロット 200 件で打ち切り） */
export function buildUploadTaskSlots(job: UploadJob): UploadTaskSlot[] {
  return job.fileSlots.map((s) => summarizeSlot(s).slot);
}

/** POST /api/upload-tasks の body */
export function buildCreateUploadTaskBody(job: UploadJob): CreateUploadTaskInput {
  const summaries = job.fileSlots.map(summarizeSlot);
  return {
    id: job.id,
    contentId: job.contentId,
    title: job.contentTitle,
    contentTypeId: job.contentTypeId,
    mode: job.mode,
    slots: summaries.map((x) => x.slot),
    totalBytes: summaries.reduce((sum, x) => sum + x.bytes, 0),
    startedAt: job.createdAt.toISOString()
  };
}
