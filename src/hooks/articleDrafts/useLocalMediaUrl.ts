import { useEffect, useState } from 'react';
import type { PendingRefSource } from '../../components/content-article/pendingRefPreviewContext';
import { openZipEntries, type ZipEntries } from '../../utils/zipEntry';
import { renderPdfPageToBlob } from '../../utils/pdfClient';
import { logger } from '../../utils/logger';

/** プレビュー用の PDF ページの長辺（編集中の見た目に足りれば良い） */
const PDF_PREVIEW_LONG_EDGE = 1024;

/**
 * zip を File ごとに 1 回だけ開く（extractEntryBlob は毎回開き直すので 100 枚で重い）。
 * WeakMap なので File が捨てられれば一緒に解放される。失敗は次回やり直せるよう覚えない
 */
const zipCache = new WeakMap<File, Promise<ZipEntries>>();

/** 挿入元のグリッドも同じ zip を使い回すため export する */
export function openZipOnce(file: File): Promise<ZipEntries> {
  const cached = zipCache.get(file);
  if (cached) return cached;
  const opening = openZipEntries(file);
  zipCache.set(file, opening);
  opening.catch(() => {
    if (zipCache.get(file) === opening) zipCache.delete(file);
  });
  return opening;
}

async function toBlob(source: PendingRefSource): Promise<Blob | null> {
  if (source.page != null)
    return renderPdfPageToBlob(source.file, source.page, PDF_PREVIEW_LONG_EDGE);
  if (source.entryName != null) {
    const zip = await openZipOnce(source.file);
    // 参照の名前は NFC。macOS 製の zip は entry 名が NFD のことがあるので正規化して引く
    const want = source.entryName.normalize('NFC');
    const actual = zip.names.find((n) => n.normalize('NFC') === want);
    return actual === undefined ? null : zip.getBlob(actual);
  }
  return source.file;
}

/**
 * 保存前のファイルを描画用の object URL にする。アンマウント・参照先の変更で revoke する。
 * 作れるまでは url が null（読み込み中）、失敗したら failed が true。
 * source は呼び出しごとに新しいオブジェクトでも良い（File・entryName・page で同一性を見る）
 */
export function useLocalMediaUrl(source: PendingRefSource | null): {
  url: string | null;
  failed: boolean;
} {
  const file = source?.file ?? null;
  const entryName = source?.entryName;
  const page = source?.page;
  const [state, setState] = useState<{ url: string | null; failed: boolean }>({
    url: null,
    failed: false
  });

  useEffect(() => {
    if (!file) return;
    let cancelled = false;
    let created: string | null = null;
    toBlob({ kind: 'other', file, entryName, page, displayName: '' })
      .then((blob) => {
        if (!blob) throw new Error('entry not found');
        created = URL.createObjectURL(blob);
        if (cancelled) {
          URL.revokeObjectURL(created);
          return;
        }
        setState({ url: created, failed: false });
      })
      .catch((e: unknown) => {
        logger.warn('useLocalMediaUrl', '保存前のファイルを読み出せませんでした', {
          error: e instanceof Error ? e.message : String(e)
        });
        if (!cancelled) setState({ url: null, failed: true });
      });
    return () => {
      cancelled = true;
      if (created) URL.revokeObjectURL(created);
    };
  }, [file, entryName, page]);

  return file ? state : { url: null, failed: false };
}
