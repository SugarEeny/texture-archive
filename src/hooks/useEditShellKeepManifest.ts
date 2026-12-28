import { useCallback } from 'react';
import type { KeepEntry } from '../contexts/UploadQueueContext';
import {
  buildEditKeepManifests,
  type BuildEditKeepManifestsInput
} from './pageBase/buildEditKeepManifests';

interface UseEditShellKeepManifestParams extends BuildEditKeepManifestsInput {
  onConfirmed: (
    slot0Keep: KeepEntry[] | null,
    variantKeepBySlotId: Record<string, KeepEntry[]>
  ) => void;
}

/** 編集の確定で finalize へ渡す keep マニフェストを組み立てて onConfirmed へ渡す（組み立ては buildEditKeepManifests） */
export function useEditShellKeepManifest({
  mainSlotFiles,
  slots,
  archiveEntriesPerSlot,
  onConfirmed
}: UseEditShellKeepManifestParams) {
  return useCallback(() => {
    const { slot0Keep, variantKeepBySlotId } = buildEditKeepManifests({
      mainSlotFiles,
      slots,
      archiveEntriesPerSlot
    });
    onConfirmed(slot0Keep, variantKeepBySlotId);
  }, [mainSlotFiles, slots, archiveEntriesPerSlot, onConfirmed]);
}
