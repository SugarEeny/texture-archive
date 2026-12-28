import type { ContentDetail } from '../types/ui';
import { useProcessingStatus } from './useProcessingStatus';
import { resolveDetailUploadState, type DetailUploadState } from '../utils/detailUploadState';

/** 作品詳細の処理中の見せ方（判定は resolveDetailUploadState） */
export function useDetailUploadState(
  content: Pick<ContentDetail, 'id' | 'uploadState'>
): DetailUploadState {
  const local = useProcessingStatus(content.id);
  return resolveDetailUploadState(local, content.uploadState);
}
