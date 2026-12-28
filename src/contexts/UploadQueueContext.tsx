// Context 定義と型のみ（Provider は UploadQueueProvider.tsx。react-refresh 対応で分離）
import { createContext } from 'react';
import type { FileSlot } from '../utils/fileUtils';
import type { UploadJob, EnqueueParams } from './uploadQueueJobs';

export type { UploadStatus, KeepEntry, UploadJob, EnqueueParams } from './uploadQueueJobs';

export interface UploadQueueContextType {
  jobs: UploadJob[];
  enqueueUpload: (params: EnqueueParams) => void;
  attachFilesToJob: (jobId: string, fileSlots: FileSlot[]) => void;
  retryJob: (jobId: string) => void;
  dismissJob: (jobId: string) => void;
  pauseJob: (jobId: string) => void;
  resumeJob: (jobId: string) => void;
  cancelJob: (jobId: string, opts?: { deleteContent?: boolean }) => Promise<void>;
}

export const UploadQueueContext = createContext<UploadQueueContextType | null>(null);
