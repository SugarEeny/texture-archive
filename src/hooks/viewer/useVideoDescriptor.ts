import { useEffect, useState } from 'react';
import { api } from '../../services/api';
import type { VideoPlaybackDescriptor, VideoQuality } from '../../types/video';

/**
 * 責務: 指定コンテンツ/画質の再生記述子をサーバから取得する。
 * 利用元: PersistentVideoContext
 * 依存: api.getVideoPlayback
 * 注意: contentId / quality / fileIndex / version / audioTrack いずれかの変更で再取得。
 *       version は content.updatedAt を渡すことで finalize 後のキャッシュバストに使われる。
 *       audioTrack（null = 既定トラック）の変更でも再取得する。呼び出し側は
 *       `session?.audioTrack ?? null` のように null へ正規化して渡す（undefined / null の
 *       揺れで無駄な再取得を起こさないため）。
 *       アンマウント後の setState を防ぐ。
 *       contentId=0 はセッションなし（PersistentVideoContext 未使用時）の番兵値で、
 *       取得をスキップし descriptor/error を null にクリアする。
 */
export function useVideoDescriptor(
  contentId: number,
  quality: VideoQuality,
  fileIndex = 0,
  version?: string,
  audioTrack: number | null = null
) {
  const [descriptor, setDescriptor] = useState<VideoPlaybackDescriptor | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- フェッチ開始時の error リセット
    setError(null);
    if (!contentId) {
      setDescriptor(null);
      return;
    }
    api
      .getVideoPlayback(contentId, {
        quality,
        fileIndex,
        ...(version ? { version } : {}),
        ...(audioTrack !== null ? { audioTrack } : {})
      })
      .then((d) => active && setDescriptor(d))
      .catch((e) => active && setError(e instanceof Error ? e.message : String(e)));
    return () => {
      active = false;
    };
  }, [contentId, quality, fileIndex, version, audioTrack]);

  return { descriptor, error };
}
