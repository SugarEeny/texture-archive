import { useEffect, useState, useCallback } from 'react';
import type { RefObject } from 'react';
import { loadVolume, saveVolume } from './videoVolumeStore';
import { loadDefaultRate } from './useVideoDefaultRate';

export interface VideoControllerState {
  playing: boolean;
  currentTime: number;
  duration: number;
  muted: boolean;
  volume: number;
  rate: number;
}

export interface VideoController extends VideoControllerState {
  /** バッファ待ち（先読み/ストール）か。一時停止中の先読みでは true になり得る */
  buffering: boolean;
  /** シーク中（seeking→seeked の間）。一時停止中でもスピナーを出す対象 */
  seeking: boolean;
  /** ユーザーが再生を意図しているか（一時停止中は false）。buffering スピナーの抑制に使う */
  intendPlay: boolean;
  togglePlay: () => void;
  seek: (t: number) => void;
  seekBy: (dt: number) => void;
  toggleMute: () => void;
  setVolume: (v: number) => void;
  setRate: (r: number) => void;
}

const INITIAL: VideoControllerState = {
  playing: false,
  currentTime: 0,
  duration: 0,
  muted: false,
  volume: 1,
  rate: 1
};

/** 音量/速度の永続化先。動画と音声でストアを分離するための注入ポイント */
export interface MediaControllerPersistence {
  loadVolume: () => { volume: number; muted: boolean };
  saveVolume: (state: { volume: number; muted: boolean }) => void;
  loadRate: () => number;
}

const VIDEO_PERSISTENCE: MediaControllerPersistence = {
  loadVolume,
  saveVolume,
  loadRate: loadDefaultRate
};

/**
 * 責務: <video>/<audio> 要素の再生状態を購読し、再生操作 API を提供する。
 * 利用元: PersistentVideoContext / PersistentAudioProvider
 * 依存: HTMLMediaElement イベント
 * 注意: メディア要素は永続要素（Provider マウント時に一度だけ生成）のため、保存済み音量/速度の
 *       適用はここでは行わない（PersistentVideoContext の openSession がセッション開始の
 *       たびに適用する）。ここで行うのは常時のイベント購読のみ。
 *       persistence は effect deps に入るため、呼び出し側はモジュール定数等の安定参照を渡すこと。
 *       seek/seekBy は要素への書き込みと同時に currentTime を楽観更新する: timeupdate 待ちだと
 *       シークバーが「クリック位置 → 旧位置 → クリック位置」と往復して見える（docs/lessons.md）。
 *       楽観値は seeked の sync() で実位置（seekable 範囲外はブラウザがクランプする）へ収束する。
 */
export function useVideoController(
  videoRef: RefObject<HTMLMediaElement | null>,
  persistence: MediaControllerPersistence = VIDEO_PERSISTENCE
): VideoController {
  const [state, setState] = useState<VideoControllerState>(() => ({
    ...INITIAL,
    ...persistence.loadVolume(),
    rate: persistence.loadRate()
  }));
  const [buffering, setBuffering] = useState(false);
  const [seeking, setSeeking] = useState(false);
  const [intendPlay, setIntendPlay] = useState(true);

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const sync = () =>
      setState({
        playing: !v.paused,
        currentTime: v.currentTime,
        duration: Number.isFinite(v.duration) ? v.duration : 0,
        muted: v.muted,
        volume: v.volume,
        rate: v.playbackRate
      });
    const on = () => setBuffering(true);
    const off = () => setBuffering(false);
    // 再生が進んでいれば必ずスピナー解除（seeked/playing/canplay の取りこぼし対策）
    const onTime = () => {
      sync();
      if (!v.paused) setBuffering(false);
    };
    const onPlay = () => setIntendPlay(true);
    const onPause = () => setIntendPlay(false);
    const onSeekStart = () => setSeeking(true);
    // シーク完了時は実位置へ同期する（楽観更新した値がクランプされていた場合の是正）
    const onSeekEnd = () => {
      setSeeking(false);
      sync();
    };
    const onVolume = () => persistence.saveVolume({ volume: v.volume, muted: v.muted });
    const syncEvents = ['durationchange', 'play', 'pause', 'volumechange', 'ratechange'];
    const bufOn = ['waiting', 'stalled'];
    const bufOff = ['playing', 'canplay', 'canplaythrough', 'loadeddata', 'pause'];
    v.addEventListener('timeupdate', onTime);
    v.addEventListener('play', onPlay);
    v.addEventListener('pause', onPause);
    v.addEventListener('seeking', onSeekStart);
    v.addEventListener('seeked', onSeekEnd);
    v.addEventListener('volumechange', onVolume);
    syncEvents.forEach((e) => v.addEventListener(e, sync));
    bufOn.forEach((e) => v.addEventListener(e, on));
    bufOff.forEach((e) => v.addEventListener(e, off));
    sync();
    return () => {
      v.removeEventListener('timeupdate', onTime);
      v.removeEventListener('play', onPlay);
      v.removeEventListener('pause', onPause);
      v.removeEventListener('seeking', onSeekStart);
      v.removeEventListener('seeked', onSeekEnd);
      v.removeEventListener('volumechange', onVolume);
      syncEvents.forEach((e) => v.removeEventListener(e, sync));
      bufOn.forEach((e) => v.removeEventListener(e, on));
      bufOff.forEach((e) => v.removeEventListener(e, off));
    };
  }, [videoRef, persistence]);

  const act = useCallback(
    (fn: (v: HTMLMediaElement) => void) => {
      const v = videoRef.current;
      if (v) fn(v);
    },
    [videoRef]
  );

  // シーク位置を要素へ書き込み、読み戻した値で state も即座に進める（楽観更新）。
  // timeupdate を待つと表示が一度旧位置へ戻り、シークバーが往復して見える。
  const applySeek = useCallback(
    (compute: (v: HTMLMediaElement) => number) =>
      act((v) => {
        v.currentTime = compute(v);
        const next = v.currentTime;
        setState((s) => (s.currentTime === next ? s : { ...s, currentTime: next }));
      }),
    [act]
  );

  return {
    ...state,
    buffering,
    seeking,
    intendPlay,
    togglePlay: useCallback(() => act((v) => void (v.paused ? v.play() : v.pause())), [act]),
    seek: useCallback((t: number) => applySeek(() => t), [applySeek]),
    seekBy: useCallback(
      (dt: number) => applySeek((v) => Math.max(0, v.currentTime + dt)),
      [applySeek]
    ),
    toggleMute: useCallback(() => act((v) => (v.muted = !v.muted)), [act]),
    setVolume: useCallback(
      (vol: number) => act((v) => ((v.volume = vol), (v.muted = vol === 0))),
      [act]
    ),
    setRate: useCallback((r: number) => act((v) => (v.playbackRate = r)), [act])
  };
}
