import { useEffect, useState } from 'react';
import { api } from '../../services/api';
import { isVideoFile } from '../../utils/fileUtils';
import type { VideoPlaybackDescriptor } from '../../types/video';
import type { ThumbnailSubject } from './resolveThumbnailChoice';

/**
 * 責務: プレビューする動画の再生記述子（useVideoPlayback が受ける型）を返す。
 *       手元の File は object URL の direct 記述子を合成し、サーバー動画は api.getVideoPlayback で取る。
 * 利用元: usePreviewVideoTransport
 * 依存: api.getVideoPlayback / URL.createObjectURL
 * 注意: 選択が変わったら古い応答は捨てる（結果は鍵が一致するときだけ返す）。
 *       手元の object URL は切替・アンマウントで revoke する。動画でない subject は null。
 */
export function usePreviewVideoSource(subject: ThumbnailSubject | null): {
  descriptor: VideoPlaybackDescriptor | null;
  error: boolean;
} {
  const localFile =
    subject?.kind === 'file' && isVideoFile(subject.file.name) ? subject.file : null;
  const server = subject?.kind === 'serverVideo' ? subject : null;
  const serverKey = server ? `${server.contentId}:${server.fileIndex}` : null;
  const contentId = server?.contentId;
  const fileIndex = server?.fileIndex;

  const [local, setLocal] = useState<{ file: File; descriptor: VideoPlaybackDescriptor } | null>(
    null
  );
  const [remote, setRemote] = useState<{
    key: string;
    descriptor: VideoPlaybackDescriptor | null;
  } | null>(null);

  useEffect(() => {
    if (!localFile) return;
    const url = URL.createObjectURL(localFile);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- ObjectURL ライフサイクルと表示状態の同期
    setLocal({ file: localFile, descriptor: directDescriptor(url) });
    return () => URL.revokeObjectURL(url);
  }, [localFile]);

  useEffect(() => {
    if (serverKey == null || contentId == null || fileIndex == null) return;
    let cancelled = false;
    api
      .getVideoPlayback(contentId, { fileIndex })
      .then((descriptor) => {
        if (!cancelled) setRemote({ key: serverKey, descriptor });
      })
      .catch(() => {
        if (!cancelled) setRemote({ key: serverKey, descriptor: null });
      });
    return () => {
      cancelled = true;
    };
  }, [serverKey, contentId, fileIndex]);

  if (localFile) {
    return { descriptor: local?.file === localFile ? local.descriptor : null, error: false };
  }
  if (serverKey != null && remote?.key === serverKey) {
    return { descriptor: remote.descriptor, error: remote.descriptor == null };
  }
  return { descriptor: null, error: false };
}

function directDescriptor(url: string): VideoPlaybackDescriptor {
  return {
    mode: 'direct',
    url,
    codec: null,
    height: null,
    durationMs: null,
    fps: null,
    qualities: [],
    audioTracks: [],
    audioTrack: null
  };
}
