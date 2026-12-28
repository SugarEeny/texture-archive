/**
 * 責務: 音声・動画ビューアーで、ブックマークリストの連続再生の手順と個人設定から送りの規則を決め、
 *       useBookmarkListAutoAdvance に渡す（区間・曲の終わり / 点の設定で次の項目へ）。
 * 利用元: VideoViewerBody / AudioViewerBody
 * 依存: bookmarkListPlaybackStore / bookmarkListPlaybackSettingStore（読み取り専用。取得は帯が始める）/
 *       useBookmarkListPlaybackControls / useBookmarkListAutoAdvance
 * 注意: 手順の作品・ファイルがいま鳴っているときだけ active にする（遷移直後に前の曲がまだ
 *       鳴っている間の誤発火を防ぐ）。A-B ループが off 以外の間は送らない。
 *       最後の項目の終わりでは一時停止してから終える（区間の先まで流し続けない）。
 *       ただし「止めずに鳴らし続ける」設定（keepPlaying）が on なら止めない。
 */
import type { RefObject } from 'react';
import { useBookmarkListPlayback } from '../../utils/bookmarkListPlaybackStore';
import { useBookmarkListPlaybackSettingReadOnly } from '../../utils/bookmarkListPlaybackSettingStore';
import { DEFAULT_PLAYBACK_ADVANCE, advanceRuleOf } from '../../utils/bookmarkListPlayback';
import { useBookmarkListPlaybackControls } from '../useBookmarkListPlaybackControls';
import { useBookmarkListAutoAdvance } from './useBookmarkListAutoAdvance';

export interface UseBookmarkListMediaAdvanceArgs {
  mediaRef: RefObject<HTMLMediaElement | null>;
  /** いま鳴っている作品（音声は混在キューの再生中の作品） */
  contentId: number | null;
  fileIndex: number;
  loopActive: boolean;
}

export function useBookmarkListMediaAdvance(args: UseBookmarkListMediaAdvanceArgs): void {
  const { mediaRef, contentId, fileIndex, loopActive } = args;
  const session = useBookmarkListPlayback();
  const setting = useBookmarkListPlaybackSettingReadOnly() ?? DEFAULT_PLAYBACK_ADVANCE;
  const { next } = useBookmarkListPlaybackControls();
  const step = session ? session.steps[session.index] : null;
  const isMedia = step != null && (step.kind === 'video' || step.kind === 'audio');
  const active = isMedia && step.contentId === contentId && step.fileIndex === fileIndex;
  const isLast = session != null && session.index === session.steps.length - 1;
  const advance = () => {
    if (isLast && !setting.keepPlaying) mediaRef.current?.pause();
    next();
  };
  useBookmarkListAutoAdvance({
    mediaRef,
    rule: step && isMedia ? advanceRuleOf(step, setting) : null,
    active,
    loopActive,
    onAdvance: advance
  });
}
