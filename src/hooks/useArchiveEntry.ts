import { useState, useEffect } from 'react';
import type { ArchiveEntry } from '../types/ui';
import { api } from '../services/api';
import { logger } from '../utils/logger';

interface State {
  entries: ArchiveEntry[];
  isLoading: boolean;
  error: boolean;
}

const IDLE: State = { entries: [], isLoading: false, error: false };

/**
 * アーカイブ1件の中身だけを取る（ドリルダウンで開いたときに呼ぶ）。
 *
 * **一覧を描くために全アーカイブを開かない。** 従来は詳細ページを開いた瞬間に
 * その作品の全 cbz を開いており、248ファイルの作品ではサーバが 248 個の ZipReader を
 * 同時に立ち上げて約1.3MB を返していた（キャッシュ無し・毎回）。
 * 一覧側はファイル名の拡張子だけでアーカイブかどうかを判断できるので、
 * 中身が要るのは「開いたその1件」だけ。
 *
 * `fileIndex` が undefined の間は何も取りに行かない（パネルが閉じている状態）。
 * どのファイルのものかを state に添えて持ち、**別のファイルへ切り替えた瞬間は
 * 前の中身を返さない**（全件版の useArchiveEntries が早期 return で state を更新せず、
 * バリアント切替で前の中身を貼り付けていた事故と同じ形を避ける）。
 */
export function useArchiveEntry(contentId: number | undefined, fileIndex: number | undefined) {
  const [loaded, setLoaded] = useState<{
    contentId: number;
    fileIndex: number;
    entries: ArchiveEntry[];
  } | null>(null);
  const [failed, setFailed] = useState<{ contentId: number; fileIndex: number } | null>(null);

  useEffect(() => {
    if (contentId === undefined || fileIndex === undefined) return;
    let alive = true;
    api
      .getArchiveEntries(contentId, fileIndex)
      .then((data) => {
        if (!alive) return;
        const hit = data.files.find((f) => f.fileIndex === fileIndex);
        setLoaded({ contentId, fileIndex, entries: hit?.entries ?? [] });
      })
      .catch((err) => {
        if (!alive) return;
        logger.error('useArchiveEntry', 'アーカイブの中身の取得に失敗', err);
        setFailed({ contentId, fileIndex });
      });
    return () => {
      alive = false;
    };
  }, [contentId, fileIndex]);

  if (contentId === undefined || fileIndex === undefined) return IDLE;

  const isSame = (x: { contentId: number; fileIndex: number } | null) =>
    x !== null && x.contentId === contentId && x.fileIndex === fileIndex;

  // 読み込み中は state を持たずに導出する。effect の中で同期的に setState すると
  // react-hooks の set-state-in-effect に触れる（docs/lessons.md）
  const settled = isSame(loaded) || isSame(failed);
  return {
    entries: isSame(loaded) ? (loaded as NonNullable<typeof loaded>).entries : [],
    isLoading: !settled,
    error: isSame(failed)
  };
}
