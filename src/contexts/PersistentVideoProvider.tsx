/**
 * 責務: アプリ内ナビゲーションを跨いで永続する単一の <video> ノードを保持し、
 *       descriptor/playback/controller/progress を束ねてセッション単位で駆動する。
 * 利用元: AppLayout（マウント）/ useVideoViewerOrchestrator（消費）
 * 依存: useVideoDescriptor / useVideoPlayback / useVideoController / useVideoLoopSource / useVideoProgress /
 *       useMediaViewSession（閲覧統計。渡すのは contentId / fileIndex だけで、
 *       session 由来の値を渡すと changeQuality のたびにセッションが分裂する）
 * 注意: <video> は JSX ではなく document.createElement で生成し、mountInto/returnHome で
 *       home host（本 Provider が常時保持する非表示 div）と viewer スロットの間を
 *       appendChild により再ペアレントする。ノード同一性を保つことで hls.js/再生状態が維持される。
 *       session=null は「セッションなし」を表し、内部では contentId=0 の番兵値として
 *       descriptor/progress フックへ渡す（両フックとも 0 で取得/保存をスキップする）。
 *       openSession は contentId が変わるたびに resumeAtRef を 0 にリセットする
 *       （別コンテンツへの取り違い seek を防ぐ）。changeQuality / changeAudioTrack は
 *       同一セッション内の切替のため、現在位置を resumeAtRef に積んでから
 *       session.quality / session.audioTrack のみ更新する（同型）。
 *       openSession は audioTrack を引き継がない（選択を記憶しない要件）: params を
 *       そのまま session にするだけなので、呼び出し側が渡さなければ既定トラックへ戻る。
 *       区間ループ（A-B 区間リピートの MSE 継ぎ目なしループ）: useVideoLoopSource が再生ソースの
 *       差し替えと 2 つの時間軸（media 時刻 / 原本の時刻）の換算を持つ。descriptor はそのまま保ち、
 *       useVideoPlayback へは loop.playbackDescriptor（ループ中は mode 'mse-loop'）と
 *       loop.mseHandlers を渡す。changeQuality/changeAudioTrack は session を更新する前に必ず
 *       loop.holdPosition() を呼ぶ（今の原本の時刻を resumeAtRef へ積むだけ。ループは descriptor が
 *       変わった時点で外れ、付け直しは 1 回で済む）。closeSession は loop.exitLoop() を呼ぶ。
 *       loopIteration は周回ごとにしか変わらないが、購読するのはビューアーだけなので
 *       レイアウト層が購読する低頻度側ではなく高頻度側（VideoPlayerContext）へ置く。
 *       保存済み音量/ミュート/再生速度は openSession のたびに <video> へ適用する
 *       （<video> は Provider マウント時に一度生成されるだけの永続要素のため、
 *       useVideoController 側の「マウント時に一度だけ」初期化には乗らない。
 *       changeQuality では意図的に再適用しない＝同一セッション内でのユーザー操作を維持する）。
 *       PiP: leavepictureinpicture 時、現在ルートが viewer でなければセッションを停止
 *       （D5）。route-invariant effect（location 変化）で、viewer 化時に PiP 中なら
 *       exit（コンテナへ復帰）、非 viewer 化時に PiP 未使用（active/pending いずれも
 *       false）なら停止する。この 1 箇所に分岐を集約することで、close ボタン/Esc/
 *       戻るボタンいずれの離脱経路でも同じルールが適用される。
 *       Context は VideoSessionContext（低頻度）/ VideoPlayerContext（高頻度）の 2 段ネストで
 *       供給し、それぞれ useMemo した値を渡す（timeupdate ≒ 秒間 4 回の c 更新を
 *       高頻度側へ隔離するため。sessionValue の全依存は useCallback / useMemo で参照安定）。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useLocation } from 'react-router-dom';
import { useVideoDescriptor } from '../hooks/viewer/useVideoDescriptor';
import { useVideoPlayback } from '../hooks/viewer/useVideoPlayback';
import { useVideoController } from '../hooks/viewer/useVideoController';
import { useVideoLoopSource } from '../hooks/viewer/useVideoLoopSource';
import { useVideoProgress } from '../hooks/viewer/useVideoProgress';
import { useMediaViewSession } from '../hooks/viewer/useMediaViewSession';
import { useVideoPictureInPicture } from '../hooks/useVideoPictureInPicture';
import { useVideoSessionLifetime } from '../hooks/viewer/useVideoSessionLifetime';
import { loadVolume } from '../hooks/viewer/videoVolumeStore';
import { loadDefaultRate } from '../hooks/viewer/useVideoDefaultRate';
import { isViewerPath } from '../utils/routePredicates';
import type { VideoQuality } from '../types/video';
import {
  VideoSessionContext,
  VideoPlayerContext,
  type VideoSession
} from './PersistentVideoContext';

const NO_SESSION_CONTENT_ID = 0;

export function PersistentVideoProvider({ children }: { children: ReactNode }) {
  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const homeHostRef = useRef<HTMLDivElement | null>(null);
  const resumeAtRef = useRef(0);
  const [session, setSession] = useState<VideoSession | null>(null);

  if (videoElRef.current === null) {
    const v = document.createElement('video');
    // **既定は false**。要素は Provider の生涯ずっと残るため、ここで true にしておくと
    // 「セッションを開いていないのに src が付いた瞬間に鳴る」経路が常に開いたままになる。
    // 再生の意思は openSession が持つ（音声側の shouldPlayRef → element.autoplay と同じ形）
    v.autoplay = false;
    v.playsInline = true;
    v.className = 'absolute inset-0 h-full w-full object-contain';
    videoElRef.current = v;
  }

  useEffect(() => {
    if (videoElRef.current && homeHostRef.current && !videoElRef.current.parentElement) {
      homeHostRef.current.appendChild(videoElRef.current);
    }
  }, []);

  const { descriptor, error } = useVideoDescriptor(
    session?.contentId ?? NO_SESSION_CONTENT_ID,
    session?.quality ?? 'original',
    session?.fileIndex ?? 0,
    session?.version,
    session?.audioTrack ?? null
  );
  const c = useVideoController(videoElRef);
  const loop = useVideoLoopSource({ videoRef: videoElRef, descriptor, resumeAtRef, c });
  const { reloading } = useVideoPlayback(
    videoElRef,
    loop.playbackDescriptor,
    resumeAtRef,
    loop.mseHandlers
  );
  useVideoProgress(
    videoElRef,
    session?.contentId ?? NO_SESSION_CONTENT_ID,
    session?.skipResume ?? false,
    session?.startAtMs,
    session?.fileIndex ?? 0
  );
  // 閲覧統計（視聴時間・作品尺）。数え方と PiP の扱いは useMediaViewSession 側に閉じてある
  useMediaViewSession({
    mediaRef: videoElRef,
    contentId: session?.contentId ?? NO_SESSION_CONTENT_ID,
    fileIndex: session?.fileIndex ?? 0
  });

  const openSession = useCallback((params: VideoSession, opts?: { autoplay?: boolean }) => {
    resumeAtRef.current = 0;
    const v = videoElRef.current;
    if (v) {
      const applyDefaults = () => {
        const saved = loadVolume();
        v.volume = saved.volume;
        v.muted = saved.muted;
        v.playbackRate = loadDefaultRate();
      };
      applyDefaults();
      // 実ブラウザでは新ソースのロード過程（src 差替 / hls.js attachMedia）で
      // volume/muted/playbackRate がブラウザ内部的にリセットされ得るため、
      // 新ソースの準備完了(loadedmetadata)時にも一度だけ再適用する防御を入れる。
      v.addEventListener('loadedmetadata', applyDefaults, { once: true });
      v.autoplay = opts?.autoplay ?? true;
    }
    setSession(params);
  }, []);

  const { exitLoop, holdPosition } = loop;

  const closeSession = useCallback(() => {
    exitLoop();
    videoElRef.current?.pause();
    setSession(null);
  }, [exitLoop]);

  // 「音声のみ」の印を付ける。生存条件フック（離脱時の挙動 'audio'）と、ビューアーの
  // 「バックグラウンド再生」ボタン（continueAsAudioOnly。設定に関係なくこの 1 回だけ）が使う
  const markAudioOnly = useCallback(() => {
    setSession((s) => (s ? { ...s, audioOnly: true } : s));
  }, []);

  const changeQuality = useCallback(
    (q: VideoQuality) => {
      holdPosition();
      setSession((s) => (s ? { ...s, quality: q } : s));
    },
    [holdPosition]
  );

  const changeAudioTrack = useCallback(
    (audioTrack: number | null) => {
      holdPosition();
      setSession((s) => (s ? { ...s, audioTrack } : s));
    },
    [holdPosition]
  );

  const mountInto = useCallback((el: HTMLElement) => {
    if (videoElRef.current && videoElRef.current.parentElement !== el) {
      el.appendChild(videoElRef.current);
    }
  }, []);

  const returnHome = useCallback(() => {
    if (videoElRef.current && homeHostRef.current) {
      homeHostRef.current.appendChild(videoElRef.current);
    }
  }, []);

  // location は MemoryRouter/BrowserRouter いずれでも一貫して正しい値を返すため、
  // window.location ではなく useLocation() を単一の情報源として ref 経由で参照する。
  const location = useLocation();

  const locationPathRef = useRef(location.pathname);
  useEffect(() => {
    locationPathRef.current = location.pathname;
  });

  // D5: off-viewer で PiP を閉じたら停止+破棄。viewer 上ならブラウザ既定挙動
  // （コンテナへ復帰）に任せ、何もしない。
  const onLeavePip = useCallback(() => {
    if (!isViewerPath(locationPathRef.current)) closeSession();
  }, [closeSession]);
  const pip = useVideoPictureInPicture(videoElRef, onLeavePip);
  const { active: pipActive, pending: pipPending, exit: pipExit } = pip;

  const hasSession = session != null;
  // 戻り値の stopSession は今のところプロバイダ側で使わない（効果は全てフック内で閉じている）
  useVideoSessionLifetime({
    pathname: location.pathname,
    locationPathRef,
    hasSession,
    queueDriven: session?.queueDriven === true,
    audioOnly: session?.audioOnly === true,
    sessionContentId: session?.contentId ?? null,
    error,
    pipActive,
    pipPending,
    pipExit,
    closeSession,
    markAudioOnly
  });

  // 低頻度側（セッション/PiP 等）。timeupdate による c の更新ではこの参照を変えないことで、
  // VideoSessionContext のみを購読するレイアウト層の再レンダーを防ぐ（音声側と同じ分割）。
  const sessionValue = useMemo(
    () => ({
      videoRef: videoElRef,
      session,
      descriptor,
      error,
      reloading,
      openSession,
      closeSession,
      continueAsAudioOnly: markAudioOnly,
      changeQuality,
      changeAudioTrack,
      mountInto,
      returnHome,
      pip,
      activeLoop: loop.activeLoop,
      enterLoop: loop.enterLoop,
      exitLoopTo: loop.exitLoopTo,
      abandonedLoops: loop.abandonedLoops
    }),
    [
      session,
      descriptor,
      error,
      reloading,
      openSession,
      closeSession,
      markAudioOnly,
      changeQuality,
      changeAudioTrack,
      mountInto,
      returnHome,
      pip,
      loop.activeLoop,
      loop.enterLoop,
      loop.exitLoopTo,
      loop.abandonedLoops
    ]
  );

  // 高頻度側（controller 状態）。videoElRef は ref のため loop.c と loopIteration が実質の依存
  // （ループ中は原本の時刻へ換算した controller。詳細は useVideoLoopSource）。
  const playerValue = useMemo(
    () => ({ videoRef: videoElRef, c: loop.c, loopIteration: loop.loopIteration }),
    [loop.c, loop.loopIteration]
  );

  return (
    <VideoSessionContext.Provider value={sessionValue}>
      <VideoPlayerContext.Provider value={playerValue}>
        {children}
        <div
          ref={homeHostRef}
          className='fixed w-px h-px opacity-0 pointer-events-none'
          aria-hidden
        />
      </VideoPlayerContext.Provider>
    </VideoSessionContext.Provider>
  );
}
