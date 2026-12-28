import { useEffect, useState } from 'react';
import { isPreviewableEntry } from '../../utils/fileUtils';
import { extractEntryBlob } from '../../utils/zipEntry';
import type { ThumbnailSubject } from './resolveThumbnailChoice';

export interface EntryPreview {
  /** 表示用の object URL（このフックが所有。切替・アンマウントで revoke） */
  previewUrl: string | null;
  /** 展開済みの本体（サムネイルにするとき再展開しないために渡す） */
  blob: Blob | null;
  status: 'idle' | 'loading' | 'ready' | 'error';
}

const IDLE: EntryPreview = { previewUrl: null, blob: null, status: 'idle' };
const LOADING: EntryPreview = { previewUrl: null, blob: null, status: 'loading' };

interface Settled {
  archiveFile: File;
  entryName: string;
  pdfPage?: number;
  result: EntryPreview;
}

/**
 * 責務: 手元の書庫（zip / pdf）のエントリを選んだときだけ遅延展開し、プレビュー用の object URL を返す。
 * 利用元: useFilePicker
 * 依存: utils/zipEntry の extractEntryBlob / URL.createObjectURL
 * 注意: 展開途中で選択が変わったら前の結果は入れない（結果は対象が一致するときだけ返す）。
 *       画像・PDF ページ以外のエントリは展開しない。
 */
export function useEntryPreview(subject: ThumbnailSubject | null): EntryPreview {
  const entry = subject?.kind === 'entry' ? subject : null;
  const archiveFile = entry?.archiveFile;
  const entryName = entry?.entryName;
  const entrySize = entry?.entrySize ?? 0;
  const pdfPage = entry?.pdfPage;
  const previewable =
    entryName != null && isPreviewableEntry({ name: entryName, size: entrySize, pdfPage });
  const [settled, setSettled] = useState<Settled | null>(null);

  useEffect(() => {
    if (!archiveFile || entryName == null || !previewable) return;
    let cancelled = false;
    let url: string | null = null;
    const done = (result: EntryPreview) => setSettled({ archiveFile, entryName, pdfPage, result });
    extractEntryBlob(archiveFile, { name: entryName, size: entrySize, pdfPage })
      .then((blob) => {
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        done({ previewUrl: url, blob, status: 'ready' });
      })
      .catch(() => {
        if (!cancelled) done({ previewUrl: null, blob: null, status: 'error' });
      });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [archiveFile, entryName, entrySize, pdfPage, previewable]);

  if (!archiveFile || !previewable) return IDLE;
  const match =
    settled?.archiveFile === archiveFile &&
    settled.entryName === entryName &&
    settled.pdfPage === pdfPage;
  return match ? settled.result : LOADING;
}
