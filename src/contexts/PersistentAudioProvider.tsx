/**
 * 責務: アプリ内ナビゲーションを跨いで永続する単一の <audio> ノードと再生キューを保持し、
 *       トラック切替・進捗保存・動画との排他を駆動する。
 * 利用元: AppLayout（マウント、PersistentVideoProvider の内側）/ useAudioQueue・useAudioPlayer（消費）
 * 依存: useVideoController（AUDIO_PERSISTENCE 注入）/ useVideoProgress / audioQueue 純関数 /
 *       audioQueuePersistence / useVideoSession（排他制御。低頻度側のみ購読）/
 *       useMediaViewSession（閲覧統計。contentId が同じでも fileIndex が変われば
 *       別セッション＝アルバムの曲送りは1曲ごとに1本になる）
 * 注意: <audio> は表示要素を持たないため video のような mountInto/returnHome（再ペアレント）は
 *       不要で、detached のまま ref 保持する。自動再生は shouldPlayRef → element.autoplay で
 *       表現する（jsdom に play() が無いこと、実ブラウザの load 時 autoplay 挙動に合わせるため）。
 *       sessionStorage 復元時は src を貼るだけで絶対に自動再生しない。
 *       ビューアー離脱でも再生を止めない（それがこの Provider の存在理由）。停止手段は
 *       ビューアー UI と OS のメディアコントロール（後者は MediaSessionBridge が担う。
 *       MediaSession の書き手はアプリ全体で 1 箇所に集約している）。
 *       動画との関係は「キューが駆動しているか」で変わる。単発視聴（ビューアーで開いた動画）
 *       とは従来どおり相互排他（動画開始→音声 pause / 音声 play →動画 closeSession）。
 *       キュー駆動なら殺し合わず**装置の所有権を移す**（相手の要素を止めるだけ）。
 *       キュー駆動セッションを畳むのはこの Provider の責任（ビューアー側の生存条件は
 *       queueDriven を除外している） — さもないと誰も畳まず不可視のまま鳴り続ける。
 *       ended 時の isFinished PUT と useVideoProgress の定期保存の競合は、サーバ側 upsert が
 *       isFinished undefined を無視するため安全（docs/lessons.md 参照）。
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import type { ReactNode, RefObject } from 'react';
import { useVideoController } from '../hooks/viewer/useVideoController';
import { useVideoProgress } from '../hooks/viewer/useVideoProgress';
import { useMediaViewSession } from '../hooks/viewer/useMediaViewSession';
import { AUDIO_PERSISTENCE, loadAudioVolume } from '../hooks/viewer/audioVolumeStore';
import { useVideoSession } from './PersistentVideoContext';
import { useAudioQueueOps, DEFAULT_START, type StartOptions } from './useAudioQueueOps';
import { AudioQueueContext, AudioPlayerContext } from './PersistentAudioContext';
import { usePlayQueueElementEvents } from './usePlayQueueElementEvents';
import {
  resolvePlayQueueTarget,
  resolveQueueFollowUrl,
  buildQueueVideoSession
} from './playQueueDispatch';
import { loadLeaveBehavior } from '../hooks/viewer/useVideoLeaveBehavior';
import { isViewerPath, viewerContentId } from '../utils/routePredicates';
import type { AudioQueueItem } from '../utils/audioQueue';

const NO_SESSION_CONTENT_ID = 0;

export function PersistentAudioProvider({ children }: { children: ReactNode }) {
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  // 次のトラックロードで自動再生するか（ユーザー操作起点の遷移でのみ true）
  const shouldPlayRef = useRef(false);
  // エラー自動スキップの連続失敗数（キュー長以上で停止 = 無限ループ防止）
  const failCountRef = useRef(0);
  const [startOpts, setStartOpts] = useState<StartOptions>(DEFAULT_START);
  const [trackError, setTrackError] = useState<string | null>(null);

  if (audioElRef.current === null) {
    const a = document.createElement('audio');
    a.preload = 'metadata';
    const saved = loadAudioVolume();
    a.volume = saved.volume;
    a.muted = saved.muted;
    audioElRef.current = a;
  }

  // 動画側は低頻度 Context だけ購読する（timeupdate で更新される VideoPlayerContext は見ない）。
  // 装置の所有権を移すのに <video> 要素の参照が要るので、src 貼替 effect より前に取る
  // 戻り値を分割代入で受けるのは react-hooks/refs 対策（videoRef を内包するため、
  // オブジェクトのまま pv.session と読むと全プロパティアクセスが誤検知される）
  const {
    videoRef: videoElRef,
    session: videoSession,
    error: videoError,
    openSession: openVideoSession,
    closeSession: closeVideoSession,
    pip: videoPip
  } = useVideoSession();
  const hasVideoSession = videoSession != null;
  const videoQueueDriven = videoSession?.queueDriven === true;
  // 呼び出し側（src 貼替 effect / play リスナ）は deps を増やさず最新値を読むだけ
  const hasForeignVideoRef = useRef(hasVideoSession && !videoQueueDriven);
  const videoQueueDrivenRef = useRef(videoQueueDriven);
  const closeVideoRef = useRef(closeVideoSession);
  const openVideoRef = useRef(openVideoSession);
  useEffect(() => {
    hasForeignVideoRef.current = hasVideoSession && !videoQueueDriven;
    videoQueueDrivenRef.current = videoQueueDriven;
    closeVideoRef.current = closeVideoSession;
    openVideoRef.current = openVideoSession;
  });

  // 現在地。追従遷移の判定と「視聴済みを送ってよいか」の判定に使う。
  // deps には入れず ref 経由で読む（遷移のたびに src が貼り替わってはいけない）
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const pathnameRef = useRef(pathname);
  useEffect(() => {
    pathnameRef.current = pathname;
  });

  const {
    qs,
    setQs,
    repeatMode,
    setRepeatMode,
    cycleRepeatMode,
    playContent,
    playQueue,
    enqueueContent,
    playAt,
    next,
    prev,
    removeAt,
    reorder,
    clearQueue,
    dropContents
  } = useAudioQueueOps({ audioElRef, shouldPlayRef, failCountRef, setStartOpts, setTrackError });

  const currentItem = qs.currentIndex >= 0 ? (qs.queue[qs.currentIndex] ?? null) : null;

  /**
   * 進捗と閲覧統計を書いてよいのは**音声項目のときだけ**。
   *
   * キューが動画へ進んでも `<audio>` の currentTime は前の曲の位置のまま残る。
   * 作品 id だけ動画のものに差し替わると、その位置が動画作品の進捗として保存される
   * （19秒の動画に 132 秒が記録された）。動画側の持ち主は PersistentVideoProvider。
   */
  const audioItem = currentItem?.kind === 'audio' ? currentItem : null;

  const c = useVideoController(audioElRef, AUDIO_PERSISTENCE);
  useVideoProgress(
    audioElRef,
    audioItem?.contentId ?? NO_SESSION_CONTENT_ID,
    startOpts.skipResume,
    startOpts.startAtMs,
    audioItem?.fileIndex ?? 0
  );
  // 閲覧統計（再生時間・作品尺）。数え方は useMediaViewSession 側に閉じてある
  useMediaViewSession({
    mediaRef: audioElRef,
    contentId: audioItem?.contentId ?? NO_SESSION_CONTENT_ID,
    fileIndex: audioItem?.fileIndex ?? 0
  });

  // --- トラックロード（currentItem の実体が変わった時のみ src を貼替える） ---
  const currentItemRef = useRef(currentItem);
  useEffect(() => {
    currentItemRef.current = currentItem;
  });
  const trackKey = currentItem
    ? `${currentItem.contentId}:${currentItem.fileIndex}:${currentItem.version ?? ''}`
    : null;
  // 直前に鳴らしていた項目。追従遷移を「その作品のビューアーに滞在中か」で判定するのに使う
  const prevItemRef = useRef<AudioQueueItem | null>(null);
  useEffect(() => {
    const a = audioElRef.current;
    if (!a) return;
    const item = currentItemRef.current;
    if (!item) {
      a.pause();
      a.removeAttribute('src');
      // キューが空になったらキュー由来の動画セッションも畳む（残すと不可視のまま残留する）
      if (videoQueueDrivenRef.current) closeVideoRef.current();
      return;
    }
    const target = resolvePlayQueueTarget(item);
    if (target.device === 'none' || target.device === 'skip') return;

    const followUrl = resolveQueueFollowUrl(item, pathnameRef.current, prevItemRef.current);
    prevItemRef.current = item;
    if (followUrl) navigate(followUrl, { replace: true });

    if (target.device === 'video') {
      // 装置の所有権を動画へ移す（音声セッションという概念は無いので要素を止めるだけ）
      a.pause();
      // 再生の意思は音声と同じ ref で表す。**復元では false** なので勝手に鳴らない
      const shouldPlay = shouldPlayRef.current;
      shouldPlayRef.current = false;
      // 遷移先／滞在中のビューアーが URL 起点で開く。ここでも開くと二重に開いて位置が飛ぶ
      if (followUrl || viewerContentId(pathnameRef.current) === item.contentId) return;
      openVideoRef.current(buildQueueVideoSession(item), { autoplay: shouldPlay });
      return;
    }
    // 装置の所有権をこちらへ移す。**セッションは畳まず要素だけ止める** —
    // 畳むと動画へ戻ったときに開き直しになり、再生位置も画質も失われる
    videoElRef.current?.pause();
    a.autoplay = shouldPlayRef.current;
    shouldPlayRef.current = false;
    a.src = target.src;
  }, [trackKey, videoElRef, navigate]);

  // --- 要素イベント（ended: 前進/リピート / error: スキップ+ループガード / playing: 失敗カウンタ復帰） ---
  const qsRef = useRef(qs);
  useEffect(() => {
    qsRef.current = qs;
  });
  usePlayQueueElementEvents({
    audioElRef,
    videoElRef,
    videoQueueDrivenRef,
    pathnameRef,
    videoError,
    currentItemRef,
    qsRef,
    shouldPlayRef,
    failCountRef,
    setQs,
    setStartOpts,
    setTrackError,
    dropContents,
    repeatMode
  });

  // --- 動画との関係（この Provider に集約。自動再開はしない） ---
  // session/closeSession しか使わないため、timeupdate で高頻度更新される
  // VideoPlayerContext は購読しない（useVideoSession = 低頻度側のみ）
  //
  // **キューが駆動している間は殺し合わない**。1本のキューが audio→video→audio と
  // 前進するとき、従来の双方向排他だと次の音声が鳴った瞬間に自分で開いた動画セッションを
  // 閉じてしまう。キュー駆動中は「装置の所有権を移す」— 相手の要素を止めるだけで
  // セッションは畳まない（上の src 貼替 effect が pauseOther を呼ぶ）。
  useEffect(() => {
    // キュー由来でない動画（ビューアーで単発視聴中）が始まったら音声を止める
    if (hasVideoSession && !videoQueueDriven) audioElRef.current?.pause();
  }, [hasVideoSession, videoQueueDriven]);

  useEffect(() => {
    const a = audioElRef.current;
    if (!a) return;
    const onPlay = () => {
      // 相手がキュー由来でないときだけセッションごと畳む（従来どおり）
      if (hasForeignVideoRef.current) closeVideoRef.current();
    };
    a.addEventListener('play', onPlay);
    return () => a.removeEventListener('play', onPlay);
  }, []);

  // --- キュー由来の動画セッションの後始末 ---
  // ビューアー側の生存条件（useVideoSessionLifetime）は queueDriven を除外しているので、
  // 畳むのはこの Provider の責任。**判定はビューアーを出た瞬間だけ**行う —
  // 継続中に「次が無くなった」で畳むと、最後の1本が鳴っている途中で切れる。
  // 「次がある」はリピートを数えない素の次要素（D7）。repeatMode='all' の利用者だけ
  // 離脱時の挙動（leaveBehavior='stop'）が効かなくなるのを避けるため。
  // 離脱時の挙動が 'audio'（音声のみで続ける）か、セッションに音声のみの印（ビューアーの
  // 「バックグラウンド再生」ボタン）があれば、最後の 1 本でも畳まない。
  const hasPlainNext = qs.currentIndex >= 0 && qs.currentIndex < qs.queue.length - 1;
  const audioOnly = videoSession?.audioOnly === true;
  const leaveRef = useRef({
    hasPlainNext,
    videoQueueDriven,
    pipActive: videoPip.active,
    audioOnly
  });
  useEffect(() => {
    leaveRef.current = { hasPlainNext, videoQueueDriven, pipActive: videoPip.active, audioOnly };
  });
  const wasViewerRef = useRef(isViewerPath(pathname));
  useEffect(() => {
    const isViewer = isViewerPath(pathname);
    const leftViewer = wasViewerRef.current && !isViewer;
    wasViewerRef.current = isViewer;
    const {
      hasPlainNext: next,
      videoQueueDriven: driven,
      pipActive,
      audioOnly: keep
    } = leaveRef.current;
    if (leftViewer && driven && !pipActive && !next && !keep && loadLeaveBehavior() !== 'audio') {
      closeVideoRef.current();
    }
  }, [pathname]);

  const queueValue = useMemo(
    () => ({
      audioRef: audioElRef as RefObject<HTMLAudioElement | null>,
      queue: qs.queue,
      currentIndex: qs.currentIndex,
      currentItem,
      currentDevice: currentItem?.kind ?? null,
      repeatMode,
      cycleRepeatMode,
      setRepeatMode,
      playContent,
      playQueue,
      enqueueContent,
      playAt,
      next,
      prev,
      removeAt,
      reorder,
      clearQueue
    }),
    [
      qs,
      currentItem,
      repeatMode,
      cycleRepeatMode,
      setRepeatMode,
      playContent,
      playQueue,
      enqueueContent,
      playAt,
      next,
      prev,
      removeAt,
      reorder,
      clearQueue
    ]
  );

  const playerValue = useMemo(
    () => ({
      audioRef: audioElRef as RefObject<HTMLAudioElement | null>,
      c,
      trackError
    }),
    [c, trackError]
  );

  return (
    <AudioQueueContext.Provider value={queueValue}>
      <AudioPlayerContext.Provider value={playerValue}>{children}</AudioPlayerContext.Provider>
    </AudioQueueContext.Provider>
  );
}
