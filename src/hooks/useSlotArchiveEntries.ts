import { useState, useEffect } from 'react';
import type { ArchiveEntry, ContentDetailFile } from '../types/ui';
import { api } from '../services/api';

function hasArchiveExt(fileName: string | null): boolean {
  if (!fileName) return false;
  return /\.(cbz|zip)$/i.test(fileName);
}

export function useSlotArchiveEntries(
  slots: Array<{ slotId: string; contentId: number; files: ContentDetailFile[] }>
): Record<string, Map<number, ArchiveEntry[]>> {
  const [result, setResult] = useState<Record<string, Map<number, ArchiveEntry[]>>>({});

  const archiveKey = slots
    .filter((s) => s.files.some((f) => hasArchiveExt(f.fileName)))
    .map((s) => s.contentId)
    .join(',');

  useEffect(() => {
    if (!archiveKey) return;
    const archiveSlots = slots.filter((s) => s.files.some((f) => hasArchiveExt(f.fileName)));
    Promise.all(
      archiveSlots.map(({ slotId, contentId }) =>
        api
          .getArchiveEntries(contentId)
          .then((data) => ({
            slotId,
            map: new Map<number, ArchiveEntry[]>(
              data.files.map((f: { fileIndex: number; entries: ArchiveEntry[] }) => [
                f.fileIndex,
                f.entries
              ])
            )
          }))
          .catch(() => ({ slotId, map: new Map<number, ArchiveEntry[]>() }))
      )
    ).then((results) => {
      const next: Record<string, Map<number, ArchiveEntry[]>> = {};
      for (const { slotId, map } of results) next[slotId] = map;
      setResult(next);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [archiveKey]);

  return result;
}
