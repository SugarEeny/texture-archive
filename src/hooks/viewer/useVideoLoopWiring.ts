/**
 * 責務: 動画ビューアーの A-B 区間リピートを配線する。useLoopRange（区間の状態と巻き戻し）と
 *       useVideoLoopClip（区間クリップの生成要求）を束ね、巻き戻しの瞬間に継ぎ目なしループ
 *       （MSE）へ入るか、シーク方式（保険）で続けるかを選ぶ。区間と合わなくなったら原本へ戻す。
 * 利用元: useVideoViewerOrchestrator
 * 依存: useLoopRange / useVideoLoopClip / decideLoopStrategy・getMseConstructor・
 *       isAirPlayActive・isDocumentVisible（utils/mseLoopSupport）/ segmentMatchesRange
 *       （utils/videoClip）/ readMediaTime（utils/mediaClock）/ loopKey（useVideoLoopSource）/
 *       Provider の activeLoop・enterLoop・exitLoopTo・abandonedLoops・loopIteration
 * 注意: 継ぎ目なしループへ入るのは「巻き戻しの瞬間」だけ（1 回目の付け替えの引っかかりを、
 *       シーク方式の巻き戻しに紛れさせるため）。入るときは原本を seek しない（すぐ付け替えるので
 *       無駄な読み込みになる）。setSwitchTarget(t) で付け替え中の表示時刻を A に固定する。
 *       継ぎ目なしループ中は useLoopRange の巻き戻しを止め（suspendRewind）、周回は
 *       loopIteration の増加を noteWrap で count へ足す。サーバーの区間はコマ境界に合わせて
 *       あるので、B が 1 コマ先になり得て、巻き戻すと周回の頭へ飛んでしまうため。
 *       区間と合わなくなったとき（解除・A/B の微調整・ファイル切替）は、その時点の原本の
 *       時刻（mediaClock で換算済み）へ即座に戻る（表示と実際の再生がずれないことを優先）。
 *       アンマウントでもループを抜ける（ミニプレイヤーで断片を鳴らし続けないため）。
 *       戦略の選択理由は logger.info に残す（iOS 実機で保険へ落ちた理由を追えるように）。
 */
import { useCallback, useEffect, useRef } from 'react';
import type { RefObject } from 'react';
import { useLoopRange, type UseLoopRangeResult } from './useLoopRange';
import { useVideoLoopClip } from './useVideoLoopClip';
import { loopKey } from './useVideoLoopSource';
import type { VideoController } from './useVideoController';
import type { VideoClip, VideoPlaybackDescriptor } from '../../types/video';
import { frameStepSeconds } from '../../utils/videoFrame';
import { segmentMatchesRange } from '../../utils/videoClip';
import { readMediaTime } from '../../utils/mediaClock';
import {
  decideLoopStrategy,
  getMseConstructor,
  isAirPlayActive,
  isDocumentVisible
} from '../../utils/mseLoopSupport';
import { logger } from '../../utils/logger';

export interface UseVideoLoopWiringArgs {
  contentId: number;
  fileIndex: number;
  videoRef: RefObject<HTMLVideoElement | null>;
  /** Provider の controller（継ぎ目なしループ中は原本の時刻へ換算済み） */
  c: VideoController;
  descriptorMode: VideoPlaybackDescriptor['mode'] | null;
  audioTrackIndex: number;
  fps: number | null;
  /** 作品の尺（秒） */
  duration: number;
  activeLoop: VideoClip | null;
  enterLoop: (clip: VideoClip, srcSec: number) => void;
  exitLoopTo: (srcSec: number) => void;
  abandonedLoops: ReadonlySet<string>;
  loopIteration: number;
  /** 付け替え中に表示時刻を固定する先 */
  setSwitchTarget: (t: number) => void;
}

type MseCtor = { isTypeSupported?: (mime: string) => boolean };

/** 環境を読んで、このクリップで継ぎ目なしループへ入ってよいかを決める */
function canEnterMse(
  clip: VideoClip,
  mode: VideoPlaybackDescriptor['mode'],
  video: HTMLVideoElement | null,
  abandoned: ReadonlySet<string>
): boolean {
  const Ctor = getMseConstructor<MseCtor>(window as unknown as Record<string, MseCtor | undefined>);
  const { strategy, reason } = decideLoopStrategy({
    mode,
    durationSec: (clip.endMs - clip.startMs) / 1000,
    hasMse: Ctor != null,
    typeSupported: Ctor?.isTypeSupported?.(clip.mime) ?? false,
    airPlay: video ? isAirPlayActive(video) : false,
    abandoned: abandoned.has(loopKey(clip)),
    visible: isDocumentVisible(document)
  });
  logger.info('video-loop', '区間ループの方式を選んだ', { strategy, reason });
  return strategy === 'mse';
}

export function useVideoLoopWiring(args: UseVideoLoopWiringArgs): UseLoopRangeResult {
  const { contentId, fileIndex, videoRef, c, descriptorMode, audioTrackIndex, fps } = args;
  const { activeLoop, exitLoopTo, loopIteration } = args;

  // loopSeek は useLoopRange へ安定した参照で渡すので、毎レンダーの最新値は ref で読む
  const latest = useRef({ ...args, readyClip: null as VideoClip | null });
  latest.current = { ...args, readyClip: latest.current.readyClip };

  const loopSeek = useCallback((t: number) => {
    const s = latest.current;
    const ready = s.readyClip;
    if (
      !s.activeLoop &&
      ready &&
      s.descriptorMode &&
      canEnterMse(ready, s.descriptorMode, s.videoRef.current, s.abandonedLoops)
    ) {
      s.setSwitchTarget(t);
      s.enterLoop(ready, t);
      return;
    }
    s.c.seek(t);
  }, []);

  const loop = useLoopRange({
    mediaRef: videoRef,
    seek: loopSeek,
    playing: c.playing,
    duration: args.duration,
    step: frameStepSeconds(fps),
    resetKey: `${contentId}:${fileIndex}`,
    suspendRewind: activeLoop != null
  });

  const exitHere = useCallback(() => {
    const v = videoRef.current;
    exitLoopTo(v ? readMediaTime(v) : 0);
  }, [videoRef, exitLoopTo]);

  const { readyClip } = useVideoLoopClip({
    contentId,
    fileIndex,
    audioTrackIndex,
    descriptorMode,
    loopPhase: loop.range.phase,
    aMs: loop.range.a != null ? Math.round(loop.range.a * 1000) : null,
    bMs: loop.range.b != null ? Math.round(loop.range.b * 1000) : null,
    frameRate: fps,
    exitClip: exitHere
  });
  latest.current.readyClip = readyClip;

  // 区間と合わなくなったら（解除・微調整・ファイル切替）原本の今の位置へ戻る
  const { phase, a, b } = loop.range;
  useEffect(() => {
    if (!activeLoop) return;
    const matches =
      phase === 'looping' &&
      a != null &&
      b != null &&
      segmentMatchesRange(activeLoop, a * 1000, b * 1000, fps);
    if (!matches) exitHere();
  }, [activeLoop, phase, a, b, fps, exitHere]);

  // 継ぎ目なしループの周回を count へ足す（巻き戻しを自分でしない間の回数表示）
  const { noteWrap } = loop;
  useEffect(() => {
    if (loopIteration > 0) noteWrap();
  }, [loopIteration, noteWrap]);

  return loop;
}
