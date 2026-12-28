/**
 * 責務: メイン再生（音声キュー / 動画セッション）の「今の項目」と、メインが HLS かを導く。
 * 利用元: OverlayPlaybackProvider
 * 依存: AudioQueueContext / VideoSessionContext（nullable 消費）
 * 注意: mode が null（メイン無し）なら mainItem も null。一時停止中は mode が残る。
 *       動画セッションがあれば、キューが音声へ進んだ後のキュー駆動セッションでない限り動画がメイン
 *       （MediaSessionBridge の持ち主の判定と同じ）。ミニプレイヤーの表示条件（useMiniPlayerMode）は
 *       使わない — ビューアーで見ている単発の動画は表示対象外なので、ビューアーへ戻った瞬間に
 *       メインが無くなり重ねた層が全部消える。
 */
import { useContext, useMemo } from 'react';
import { AudioQueueContext } from './PersistentAudioContext';
import { VideoSessionContext } from './PersistentVideoContext';
import type { MainItemRef } from '../utils/overlayLayers';

export function useOverlayMainItem(): {
  mode: 'audio' | 'video' | null;
  mainItem: MainItemRef;
  mainIsHls: boolean;
} {
  const queue = useContext(AudioQueueContext);
  const videoCtx = useContext(VideoSessionContext);
  const videoSession = videoCtx?.session ?? null;
  const currentItem = queue?.currentItem ?? null;
  const videoIsMain =
    videoSession != null && !(videoSession.queueDriven && queue?.currentDevice === 'audio');
  const mode = videoIsMain ? 'video' : currentItem ? 'audio' : null;
  const mainIsHls = mode === 'video' && videoCtx?.descriptor?.mode === 'hls';

  const contentId = mode === 'video' ? videoSession?.contentId : currentItem?.contentId;
  const fileIndex = mode === 'video' ? videoSession?.fileIndex : currentItem?.fileIndex;
  const mainItem = useMemo<MainItemRef>(
    () =>
      mode !== null && contentId !== undefined && fileIndex !== undefined
        ? { contentId, fileIndex }
        : null,
    [mode, contentId, fileIndex]
  );
  return { mode, mainItem, mainIsHls };
}
