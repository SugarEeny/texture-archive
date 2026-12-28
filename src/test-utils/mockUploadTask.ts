import type { UploadTaskDto } from '../../server/helpers/uploadTasks/uploadTaskTypes';

/** アップロードタスク（サーバーの記録）の fixture。上書きしたい項目だけ渡す */
export function createMockUploadTask(over: Partial<UploadTaskDto> = {}): UploadTaskDto {
  return {
    id: 'task-1',
    userId: 'u1',
    username: 'alice',
    contentId: 10,
    title: '作品A',
    thumbnailUrl: null,
    contentTypeId: 'manga',
    mode: 'create',
    status: 'uploading',
    progress: 0,
    errorMessage: null,
    errorCode: null,
    fileCount: 3,
    totalBytes: 1024,
    slots: [],
    bookmarkResult: null,
    startedAt: '2026-11-21T12:00:00.000Z',
    heartbeatAt: '2026-11-21T12:00:00.000Z',
    finishedAt: null,
    ...over
  };
}
