/**
 * 責務: A-B 区間リピートを MSE の継ぎ目なしループ（断片を繰り返し追記）で行う間の「再生ソースの軸」。
 *       どの区間をループ中か（activeLoop）・useVideoPlayback へ渡す descriptor（原本 direct/hls と
 *       mse-loop の切替）・2 つの時間軸（伸び続ける media 時刻 / 原本の時刻）の換算・
 *       諦めた区間の記録・周回数を持つ。descriptor（画質/音声トラック等の選択状態）は保ち、
 *       実際に <video> へ渡す playbackDescriptor だけを差し替える。
 * 利用元: PersistentVideoProvider
 * 依存: utils/loopTimeline（mediaToSource / sourceToMedia）/ utils/mediaClock（要素に MSE の src
 *       （blob:）が付いている間だけ、要素の時刻の読み書きを原本の時刻へ換算する clock を登録）/ useVideoController の型 /
 *       useVideoPlayback の MseLoopHandlers（onFatal / onIteration の受け口）
 * 注意: ループ中の video.currentTime は 0 始まりの media 時刻（周回ごとに伸び続ける）。
 *       enterLoop(clip, srcSec) は media 時刻 = srcSec - A を resumeAtRef へ積み、exitLoopTo(srcSec) は
 *       原本の時刻をそのまま積む（useVideoPlayback が貼替後にその位置へ戻す）。
 *       **窓外シークの判定はクランプ前の目標値 t で行う**（ブラウザは seeking より先に currentTime を
 *       クランプするため、イベントでは検知できない → docs/lessons.md）。controller の seek/seekBy だけ
 *       でなく、mediaClock の seek（コマ送り等の要素への直接書き込み）も同じ振り分けを通る。
 *       区間内は今の周回の中の media 時刻へ、区間外は exitLoopTo(t)。
 *       onFatal（初期化・追記・取得の失敗等）は原本の今の時刻へ抜け、その区間を abandonedLoops に
 *       入れる（呼び出し側が decideLoopStrategy の abandoned に使い、同じ区間で MSE を再試行しない）。
 *       セッション終了ではループを抜ける（exitLoop。呼ぶのは Provider）。画質・音声トラック切替は
 *       holdPosition で今の原本の時刻を積むだけで、ループは descriptor が変わった時点で外れる
 *       （activeLoop は入ったときの descriptor と同一参照の間だけ有効な導出値）。先に抜けると原本への
 *       付け直しが resumeAt を使い切り、続く新しい画質の付け直しが 0 から始まる。
 *       loopIteration は周回ごとにしか変わらず、ループに入るたび 0 に戻る。
 *       ループ中でなければ c は引数と同一参照（素通し）。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { RefObject } from 'react';
import type {
  VideoClip,
  VideoMseLoopDescriptor,
  VideoPlaybackDescriptor,
  VideoPlaybackSource
} from '../../types/video';
import type { VideoController } from './useVideoController';
import type { MseLoopHandlers } from './useVideoPlayback';
import { mediaToSource, sourceToMedia, type LoopSegment } from '../../utils/loopTimeline';
import { setMediaClock } from '../../utils/mediaClock';
import { logger } from '../../utils/logger';

export interface UseVideoLoopSourceArgs {
  videoRef: RefObject<HTMLVideoElement | null>;
  /** 原本の再生記述子（direct / hls） */
  descriptor: VideoPlaybackDescriptor | null;
  resumeAtRef: { current: number };
  /** 素の controller */
  c: VideoController;
}

export interface UseVideoLoopSourceResult {
  /** MSE ループ中の区間。ループ中でなければ null */
  activeLoop: VideoClip | null;
  /** ループへ入る。srcSec は原本の時刻（通常 A） */
  enterLoop: (clip: VideoClip, srcSec: number) => void;
  /** 原本の時刻 srcSec へ戻ってループを抜ける。ループ中でなければ何もしない */
  exitLoopTo: (srcSec: number) => void;
  /** 今の原本の時刻へ戻ってループを抜ける（セッション終了用） */
  exitLoop: () => void;
  /**
   * 今の原本の時刻を付け直し後の着地先として積むだけ（画質・音声トラック切替用）。
   * ループは descriptor が変わった時点で外れる（付け直しを 1 回にするため、ここでは抜けない）
   */
  holdPosition: () => void;
  /** MSE を諦めた区間のキー（loopKey）。onFatal で増える */
  abandonedLoops: ReadonlySet<string>;
  /** 周回数（0 始まり）。ループに入るたび 0 に戻る */
  loopIteration: number;
  playbackDescriptor: VideoPlaybackSource | null;
  /** useVideoPlayback の第 4 引数へ渡す（参照安定） */
  mseHandlers: MseLoopHandlers;
  /** ループ中は原本の時刻へ換算した controller。それ以外は引数の c と同一参照 */
  c: VideoController;
}

export const loopKey = (clip: Pick<VideoClip, 'contentId' | 'fileName'>): string =>
  `${clip.contentId}:${clip.fileName}`;

const segOf = (clip: VideoClip): LoopSegment => ({
  startSec: clip.startMs / 1000,
  endSec: clip.endMs / 1000,
  periodSec: clip.periodSec
});

export function useVideoLoopSource(args: UseVideoLoopSourceArgs): UseVideoLoopSourceResult {
  const { videoRef, descriptor, resumeAtRef, c } = args;
  // 入ったときの descriptor（base）と組で持つ。descriptor が変わったら（画質・音声トラック切替）
  // ループは外れたものとして扱う。抜けてから session を変えると、原本への付け直しが
  // resumeAt を使い切り、続く新しい画質への付け直しが 0 から始まる（2 回付け直す）ため
  const [entry, setEntry] = useState<{
    clip: VideoClip;
    base: VideoPlaybackDescriptor | null;
  } | null>(null);
  const activeLoop = entry && entry.base === descriptor ? entry.clip : null;
  // 外れた entry は描画中に捨てる（prop の変化で state を直す React の型）。残すと、同じ descriptor
  // オブジェクトが戻ってきたときに古いループが生き返る
  if (entry && entry.base !== descriptor) setEntry(null);
  const loopRef = useRef<VideoClip | null>(null);
  loopRef.current = activeLoop;
  const descriptorRef = useRef(descriptor);
  descriptorRef.current = descriptor;
  const [abandonedLoops, setAbandoned] = useState<ReadonlySet<string>>(() => new Set());
  const [loopIteration, setLoopIteration] = useState(0);

  const setLoop = useCallback((next: VideoClip | null) => {
    loopRef.current = next;
    setEntry(next ? { clip: next, base: descriptorRef.current } : null);
  }, []);

  const enterLoop = useCallback(
    (clip: VideoClip, srcSec: number) => {
      resumeAtRef.current = Math.max(0, srcSec - clip.startMs / 1000);
      setLoopIteration(0);
      setLoop(clip);
    },
    [resumeAtRef, setLoop]
  );

  const exitLoopTo = useCallback(
    (srcSec: number) => {
      if (!loopRef.current) return;
      resumeAtRef.current = srcSec;
      setLoop(null);
    },
    [resumeAtRef, setLoop]
  );

  /** 今の原本の時刻（ループ中は media 時刻を換算する） */
  const currentSource = useCallback(() => {
    const loop = loopRef.current;
    const t = videoRef.current?.currentTime ?? 0;
    return loop ? mediaToSource(t, segOf(loop)) : t;
  }, [videoRef]);

  const holdPosition = useCallback(() => {
    resumeAtRef.current = currentSource();
  }, [resumeAtRef, currentSource]);

  const exitLoop = useCallback(() => exitLoopTo(currentSource()), [exitLoopTo, currentSource]);

  /** 原本の時刻 t への seek の振り分け。区間内は今の周回へ write、区間外は抜ける（クランプ前の値で判定） */
  const routeSeek = useCallback(
    (t: number, write: (mediaSec: number) => void) => {
      const loop = loopRef.current;
      if (!loop) return;
      const media = sourceToMedia(t, videoRef.current?.currentTime ?? 0, segOf(loop));
      if (media === null) exitLoopTo(t);
      else write(media);
    },
    [videoRef, exitLoopTo]
  );

  // 要素の時刻を直接読み書きする箇所（保存・しおり・コマ送り等）を原本の時刻へ換算する。
  // 換算するのは要素に MSE の src（blob:）が付いている間だけ。src の付け外しは useVideoPlayback の
  // effect が担い、ループの状態とは別のタイミングで起きる（抜けた直後の取り外しで pause が発火し、
  // 進捗が保存される）。ループの状態で登録を外すと、その保存が周回の時刻を拾ってしまう。
  // 区間は最後に入ったものを持ち続ける（MSE の src が残っている間はその区間の時間軸のまま）。
  const lastSegRef = useRef<LoopSegment | null>(null);
  if (activeLoop) lastSegRef.current = segOf(activeLoop);
  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const onMse = (el: HTMLMediaElement) => el.getAttribute('src')?.startsWith('blob:') === true;
    setMediaClock(v, {
      read: (el) => {
        const seg = lastSegRef.current;
        return seg && onMse(el) ? mediaToSource(el.currentTime, seg) : el.currentTime;
      },
      seek: (el, t) => {
        if (loopRef.current && onMse(el)) {
          routeSeek(t, (m) => {
            el.currentTime = m;
          });
        } else {
          el.currentTime = t;
        }
      }
    });
    return () => setMediaClock(v, null);
  }, [videoRef, routeSeek]);

  const mseHandlers = useMemo<MseLoopHandlers>(
    () => ({
      onFatal: (reason) => {
        const loop = loopRef.current;
        logger.warn('useVideoLoopSource', 'MSE ループを諦めてシーク方式へ戻す', { reason });
        if (!loop) return;
        exitLoopTo(currentSource());
        setAbandoned((prev) => new Set(prev).add(loopKey(loop)));
      },
      onIteration: (k) => setLoopIteration(k)
    }),
    [exitLoopTo, currentSource]
  );

  const playbackDescriptor = useMemo<VideoPlaybackSource | null>(() => {
    if (!activeLoop || !descriptor) return descriptor;
    const { mode: _mode, url: _url, ...rest } = descriptor;
    const loopDescriptor: VideoMseLoopDescriptor = { ...rest, mode: 'mse-loop', clip: activeLoop };
    return loopDescriptor;
    // clip オブジェクト全体でなくキーだけで判定する（新規オブジェクトが来ても、同じ区間なら
    // 参照を維持して <video> の再接続を起こさない）
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [descriptor, activeLoop?.contentId, activeLoop?.fileName]);

  const correctedC = useMemo<VideoController>(() => {
    if (!activeLoop) return c;
    const seg = segOf(activeLoop);
    const seek = (t: number) => routeSeek(t, (m) => c.seek(m));
    const seekBy = (dt: number) => seek(Math.max(0, mediaToSource(c.currentTime, seg) + dt));
    return {
      ...c,
      currentTime: mediaToSource(c.currentTime, seg),
      duration: (descriptor?.durationMs ?? 0) / 1000,
      seek,
      seekBy
    };
  }, [c, activeLoop, descriptor?.durationMs, routeSeek]);

  return {
    activeLoop,
    enterLoop,
    exitLoopTo,
    exitLoop,
    holdPosition,
    abandonedLoops,
    loopIteration,
    playbackDescriptor,
    mseHandlers,
    c: correctedC
  };
}
