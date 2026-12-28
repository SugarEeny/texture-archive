import { useState, useCallback } from 'react';
import type { UploadJob } from '../contexts/UploadQueueContext';
import type { FileMeta, FileSlot } from '../utils/fileUtils';

/**
 * リロード後の再選択待ちジョブに、選び直したファイルを名前で照合して渡す。
 * 期待するファイルが 1 つでも欠けたら渡さずエラー文言を返す。
 */
export function useResumeFilePicker(job: UploadJob, onAttach: (fileSlots: FileSlot[]) => void) {
  const [mismatchError, setMismatchError] = useState<string | null>(null);
  const allExpectedMetas: FileMeta[] = job.fileSlots.flatMap((s) => s.fileMetas ?? []);
  const expectedCount = allExpectedMetas.length;

  const handleFiles = useCallback(
    (files: File[]) => {
      const newSlots: FileSlot[] = job.fileSlots.map((slot) => ({
        ...slot,
        files: (slot.fileMetas ?? [])
          .map((meta) => files.find((f) => f.name === meta.name))
          .filter((f): f is File => f !== undefined)
      }));
      const matched = newSlots.reduce((sum, s) => sum + s.files.length, 0);
      if (matched < expectedCount) {
        setMismatchError('異なるファイルが選択されました。元のファイルを選択してください。');
        return;
      }
      setMismatchError(null);
      onAttach(newSlots);
    },
    [job.fileSlots, expectedCount, onAttach]
  );

  return { mismatchError, allExpectedMetas, handleFiles };
}
