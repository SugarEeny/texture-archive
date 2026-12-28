import { useState, useEffect, useCallback } from 'react';
import type { Entry } from '@zip.js/zip.js';
import {
  FileSlot,
  ZipEntryInfo,
  isArchiveFile,
  isPdfFileName,
  buildPdfEntries
} from '../utils/fileUtils';
import { getPdfPageCountClient } from '../utils/pdfClient';

export function useZipContents(fileSlots: FileSlot[]) {
  const [zipContents, setZipContents] = useState<Map<string, ZipEntryInfo[]>>(new Map());
  const [collapsedZips, setCollapsedZips] = useState<Set<string>>(new Set());

  useEffect(() => {
    let cancelled = false;
    const newContents = new Map<string, ZipEntryInfo[]>();
    const pending: Promise<void>[] = [];

    for (const slot of fileSlots) {
      for (const file of slot.files) {
        const key = `${slot.id}_${file.name}_${file.size}`;
        const existing = zipContents.get(key);
        if (existing) {
          newContents.set(key, existing);
        } else if (isArchiveFile(file.name)) {
          pending.push(
            (async () => {
              try {
                const { ZipReader, BlobReader } = await import('@zip.js/zip.js');
                const reader = new ZipReader(new BlobReader(file));
                const entries: Entry[] = await reader.getEntries();
                const infos: ZipEntryInfo[] = entries
                  .filter((e) => !e.directory)
                  .map((e) => ({ name: e.filename, size: e.uncompressedSize }))
                  .sort((a, b) => a.name.localeCompare(b.name));
                await reader.close();
                if (!cancelled) newContents.set(key, infos);
              } catch {
                // Silently fail for unreadable archives
              }
            })()
          );
        } else if (isPdfFileName(file.name)) {
          // PDF はブラウザで zip 読み取りできないため、pdfjs でページ数を取得して合成エントリを生成
          pending.push(
            (async () => {
              try {
                const pageCount = await getPdfPageCountClient(file);
                if (!cancelled) newContents.set(key, buildPdfEntries(pageCount));
              } catch {
                // Silently fail — poppler なし等の環境では非表示のまま
              }
            })()
          );
        }
      }
    }

    if (pending.length > 0) {
      Promise.all(pending).then(() => {
        if (!cancelled) setZipContents(new Map(newContents));
      });
    } else {
      setZipContents(newContents);
    }

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fileSlots]);

  const resetZipContents = useCallback(() => {
    setZipContents(new Map());
    setCollapsedZips(new Set());
  }, []);

  return { zipContents, collapsedZips, setCollapsedZips, resetZipContents };
}
