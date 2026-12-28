import { useContext } from 'react';
import { UploadQueueContext } from '../contexts/UploadQueueContext';

export function useUploadQueue() {
  const ctx = useContext(UploadQueueContext);
  if (!ctx) throw new Error('useUploadQueue must be used within UploadQueueProvider');
  return ctx;
}
