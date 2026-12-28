import { useCallback, useEffect, useState } from 'react';
import type { MutableRefObject, RefObject } from 'react';
import {
  useVideoController,
  type MediaControllerPersistence
} from '../../hooks/viewer/useVideoController';
import { useSeekScrub } from '../../hooks/viewer/useSeekScrub';
import { useVideoPlayback } from '../../hooks/viewer/useVideoPlayback';
import { useVideoThumbnailOffset } from '../../hooks/viewer/useVideoThumbnailOffset';
import { formatTimePrecise } from '../../utils/formatTime';
import { clampThumbnailFrameMs } from '../../utils/clampThumbnailFrameMs';
import { clampSeekSec } from '../../utils/clampSeekSec';
import { parseSeekTimeInput } from '../../utils/parseTimeInput';
import { videoSeekSteps } from '../../utils/videoSeekSteps';
import { usePreviewVideoSource } from './usePreviewVideoSource';
import type { ThumbnailSubject } from './resolveThumbnailChoice';

/** 何も保存しない。ここで音量を触ってもビューアーの音量設定を書き換えない */
const NOOP_PERSISTENCE: MediaControllerPersistence = {
  loadVolume: () => ({ volume: 1, muted: false }),
  saveVolume: () => {},
  loadRate: () => 1
};

/** 最初の位置（ms）。短尺クリップで抽出に失敗しないよう長さの半分にクランプ（VideoFileRow の frameMs と同じ規則） */
export function initialFrameMs(offsetMs: number, durationSec: number): number {
  return clampThumbnailFrameMs(offsetMs, durationSec * 1000);
}

/**
 * 責務: ファイル一覧モーダルの動画プレビューの再生操作一式（再生・コマ送り・シーク・時刻入力の下書き・最初の位置）。
 * 利用元: ファイル一覧モーダルの動画プレビュー（<video> を描画する部品）
 * 依存: usePreviewVideoSource / useVideoPlayback / useVideoController / useSeekScrub / useVideoThumbnailOffset
 * 注意: <video> を描画している間だけマウントし、subject ごとに key で作り直すこと
 *       （useVideoController は要素へ一度だけ購読するため）。音量などは何もしないストアへ流す。
 *       読み込み後に offsetMs（作品一覧のサムネ位置設定）の位置へ移す。step / seekDraft の確定は一時停止して動かす。
 */
export function usePreviewVideoTransport(
  subject: ThumbnailSubject | null,
  videoRef: RefObject<HTMLVideoElement | null>,
  fpsRef?: MutableRefObject<number | null>
) {
  const { descriptor, error } = usePreviewVideoSource(subject);
  const { reloading } = useVideoPlayback(videoRef, descriptor);
  const ctl = useVideoController(videoRef, NOOP_PERSISTENCE);
  const { offsetMs } = useVideoThumbnailOffset();
  const [draft, setDraft] = useState<string | null>(null);

  // 読み込み後に最初の位置へ移す（記述子ごとに 1 回）
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !descriptor) return;
    const apply = () => {
      video.currentTime = initialFrameMs(offsetMs, video.duration) / 1000;
    };
    if (video.readyState >= 1) {
      apply();
      return;
    }
    video.addEventListener('loadedmetadata', apply, { once: true });
    return () => video.removeEventListener('loadedmetadata', apply);
    // offsetMs は読み込み時の値で足りる（再生中に変わっても動かさない）
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoRef, descriptor]);

  const { seek } = ctl;
  const fps = descriptor?.fps;
  // 設定時（useFilePicker.pick）が読む。アンマウントで消す
  useEffect(() => {
    if (!fpsRef) return;
    fpsRef.current = fps ?? null;
    return () => {
      fpsRef.current = null;
    };
  }, [fpsRef, fps]);
  const seekTo = useCallback(
    (sec: number) => {
      const video = videoRef.current;
      seek(clampSeekSec(sec, video ? video.duration : NaN, fps));
    },
    [videoRef, seek, fps]
  );

  const step = useCallback(
    (deltaSec: number) => {
      const video = videoRef.current;
      if (!video) return;
      video.pause();
      seekTo(video.currentTime + deltaSec);
    },
    [videoRef, seekTo]
  );

  const commitDraft = useCallback(() => {
    const sec = draft == null ? null : parseSeekTimeInput(draft);
    setDraft(null);
    if (sec == null) return;
    videoRef.current?.pause();
    seekTo(sec);
  }, [draft, videoRef, seekTo]);

  const scrub = useSeekScrub(seekTo);

  return {
    descriptor,
    error,
    isPlaying: ctl.playing,
    currentTime: ctl.currentTime,
    duration: ctl.duration,
    seeking: ctl.seeking,
    buffering: ctl.buffering || reloading,
    togglePlay: ctl.togglePlay,
    seekTo,
    step,
    scrub,
    steps: videoSeekSteps(descriptor?.fps),
    /** 時刻入力欄: 打っている間は下書き、それ以外は現在位置の整形表示 */
    seekText: draft ?? formatTimePrecise(ctl.currentTime),
    setSeekText: setDraft,
    commitSeekText: commitDraft,
    cancelSeekText: useCallback(() => setDraft(null), [])
  };
}
