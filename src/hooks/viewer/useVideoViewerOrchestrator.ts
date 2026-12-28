/**
 * 責務: 動画ビューアーの全フック合成。PersistentVideoContext（記述子/再生/状態/進捗を保持）を
 *       セッション単位で駆動しつつ、全画面/ブックマーク/入力等 route-local な状態と合成して
 *       画質切替・コマ送り・派生表示状態(displayC/loading)を組み立てて返す。
 * 利用元: VideoViewerBody
 * 依存: usePersistentVideo / useVideoFullscreenOrientation / useVideoBookmarkModals /
 *       useVideoMomentAnnotations / useVideoKeyboard / useVideoGestures /
 *       useVideoLoopWiring（A-B 区間リピート。継ぎ目なしループとシーク方式の切り替えを含む）/
 *       utils/mediaClock（コマ送り・画質 / 音声トラック切替の復帰位置は原本の時刻で読み書きする）
 * 注意: 表示用 c は貼替中(reloading)に時間を switchTarget へ固定した displayC。操作系は生 controller。
 *       loop の resetKey は `${content.id}:${fileIndex}`（useVideoLoopWiring の中。changeQuality は
 *       この2値を変えずに session だけ更新するため、貼替中に currentTime が一瞬 0 に戻ってもループは
 *       解除も誤発火もしない。fileIndex が変わればループは自動解除）。
 *       画質切替(changeQuality)は pv.changeQuality に委譲するだけで openSession は呼ばない
 *       （openSession は resumeAtRef を 0 にリセットするため、画質切替の位置継続を壊してしまう）。
 *       音声トラック切替(audio.onChange)も同じ理由で pv.changeAudioTrack に委譲するだけ。
 *       changeQuality と違い何も保存しない（選択を記憶しない要件）: openSession の呼び出しに
 *       audioTrack を渡さず、effect の deps にも入れない。audio.current はサーバが実際に
 *       採用した値(descriptor.audioTrack)を返す（session 側の要求値ではなく実態と一致させる）。
 *       離脱時（onLeave）: 既に PiP 中なら常に継続（設定は無関係）。PiP 未使用時は
 *       loadLeaveBehavior() が 'pip' かつ pip.supported のときだけ pip.toggle() を試みる。
 *       'audio'（音声のみで続ける）はここでは何もしない（useVideoSessionLifetime が印を付ける）。
 *       backgroundPlay は continueAsAudioOnly で印を付けてから close する（操作バーのボタン）。
 *       reject（戻るボタン等の transient activation 欠如）は握りつぶし停止にフォールバック
 *       する（実際の停止判断は PersistentVideoContext の route-invariant effect が担う）。
 *       区間リピートの配線（巻き戻しの瞬間に継ぎ目なしループへ入るか、シーク方式で続けるか）は
 *       useVideoLoopWiring が持つ。ここは Provider の値を渡すだけ。
 *       区間の詳細調整モーダル（loopDetail）は anyModalOpen（出口ガード・回転の suspend）と自動一時停止の
 *       判定に含める。戻る操作の履歴は LoopDetailModal（UnifiedModal の closeOnBrowserBack）が積むので、
 *       ここで useBrowserBackDismiss は登録しない（二重になる）。
 */
import { useRef, useState, useMemo, useEffect, useContext } from 'react';
import type { RefObject } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useViewerExitGuard } from './useViewerExitGuard';
import { loadLeaveBehavior } from './useVideoLeaveBehavior';
import { useVariantSwitchNavigation } from './useVariantSwitchNavigation';
import { resolveVariantMembers, resolveViewerTitle } from '../../utils/variantDisplay';
import type { ContentDetail } from '../../types/ui';
import type { VideoQuality } from '../../types/video';
import { timeToFrame, frameToTime } from '../../utils/videoFrame';
import { readMediaTime, seekMediaTime } from '../../utils/mediaClock';
import { nextVolume } from '../../utils/videoInput';
import { useVideoLoopWiring } from './useVideoLoopWiring';
import { useLoopDetailModal } from './useLoopDetailModal';
import { usePersistentVideo } from '../../contexts/PersistentVideoContext';
import { AudioQueueContext } from '../../contexts/PersistentAudioContext';
import { useVideoFullscreenOrientation } from './useVideoFullscreenOrientation';
import { useVideoBookmarkModals } from './useVideoBookmarkModals';
import { useVideoMomentAnnotations } from './useVideoMomentAnnotations';
import { useVideoKeyboard } from './useVideoKeyboard';
import { useVideoGestures } from './useVideoGestures';
import { useVideoDefaultQuality, shownQuality } from './useVideoDefaultQuality';
import { useVideoTrackNav } from './useVideoTrackNav';
import { RATE_OPTIONS, type VideoRate } from './useVideoDefaultRate';
import { useVideoSpeedOverlay } from './useVideoSpeedOverlay';
import { useVideoVolumeOverlay } from './useVideoVolumeOverlay';
import { useBrowserBackDismiss } from '../useBrowserBackDismiss';
import { useVideoFileSwitchNavigation } from './useVideoFileSwitchNavigation';
import { useVideoAutoPauseOnModal } from './useVideoAutoPauseOnModal';
import { useRotateFullscreen } from './useRotateFullscreen';

export function useVideoViewerOrchestrator(
  content: ContentDetail,
  containerRef: RefObject<HTMLDivElement | null>
) {
  const [searchParams, setSearchParams] = useSearchParams();
  // ?restart=1 があるときは useVideoProgress の自動再開をスキップして先頭から再生
  const skipResume = searchParams.get('restart') === '1';
  // ?t=<ms> はカード進捗バーからの明示開始位置（非負整数のみ有効）
  const tParam = searchParams.get('t');
  const startAtMs = tParam != null && /^\d+$/.test(tParam) ? Number(tParam) : undefined;
  // ?file=N はカード進捗バーからの複数ファイル選択（非負整数のみ有効、既定0）
  const fileParam = searchParams.get('file');
  const fileIndex = fileParam != null && /^\d+$/.test(fileParam) ? Number(fileParam) : 0;
  const { quality: defaultQuality, setQuality: setDefaultQuality } = useVideoDefaultQuality();
  // 新規セッション開始時だけ使う初期画質。openSession の deps に quality を含めない
  // ため（changeQuality 経由の更新と衝突させないため）ref 経由で読む。
  const defaultQualityRef = useRef(defaultQuality);
  defaultQualityRef.current = defaultQuality;
  const [switchTarget, setSwitchTarget] = useState(0);
  const [barsVisible, setBarsVisible] = useState(true);
  const [variantOpen, setVariantOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  useBrowserBackDismiss(variantOpen, () => setVariantOpen(false));
  useBrowserBackDismiss(settingsOpen, () => setSettingsOpen(false));

  const pv = usePersistentVideo();
  const { videoRef, c, reloading, descriptor, error, openSession } = pv;

  // このビューアーの作品が再生キューの現在アイテムなら、開くセッションはキュー駆動。
  // Provider 外（テスト等）で throw しないよう useContext を直接使う。
  // **deps には入れず ref で読む** — キューが別作品へ進んだ瞬間に false へ変わると、
  // この effect が再実行されて古い作品のセッションを開き直してしまう。
  const queueCtx = useContext(AudioQueueContext);
  const queueItem = queueCtx?.currentItem;
  const queueDrivenRef = useRef(false);
  queueDrivenRef.current = queueItem?.kind === 'video' && queueItem.contentId === content.id;

  useEffect(() => {
    openSession({
      queueDriven: queueDrivenRef.current,
      contentId: content.id,
      title: content.title,
      thumbnailUrl: content.thumbnailUrl,
      fileCount: content.files.length,
      fileIndex,
      quality: defaultQualityRef.current,
      version: content.updatedAt,
      startAtMs,
      skipResume
    });
  }, [
    openSession,
    content.id,
    content.title,
    content.thumbnailUrl,
    content.files.length,
    fileIndex,
    content.updatedAt,
    startAtMs,
    skipResume
  ]);

  const { isFullscreen, toggle: toggleFullscreen } = useVideoFullscreenOrientation(containerRef);
  const ma = useVideoMomentAnnotations(content.id);
  const bm = useVideoBookmarkModals(content.id, content.bookmarks, videoRef, fileIndex, ma);

  const fps = descriptor?.fps ?? null;
  const changeQuality = (q: VideoQuality) => {
    setSwitchTarget(videoRef.current ? readMediaTime(videoRef.current) : 0);
    setDefaultQuality(q);
    pv.changeQuality(q);
  };
  const changeAudioTrack = (index: number) => {
    setSwitchTarget(videoRef.current ? readMediaTime(videoRef.current) : 0);
    pv.changeAudioTrack(index);
  };
  const stepFrame = (dir: number) => {
    const v = videoRef.current;
    if (!v || !fps) return;
    v.pause();
    seekMediaTime(v, frameToTime(timeToFrame(readMediaTime(v), fps) + dir, fps));
  };
  const stepRate = (dir: 1 | -1) => {
    const i = RATE_OPTIONS.indexOf(c.rate as VideoRate);
    const base = i === -1 ? RATE_OPTIONS.indexOf(1) : i;
    c.setRate(RATE_OPTIONS[Math.min(RATE_OPTIONS.length - 1, Math.max(0, base + dir))]);
  };
  const stepVolume = (dir: 1 | -1) => c.setVolume(nextVolume(c.volume, dir));
  const speedOverlay = useVideoSpeedOverlay(c.rate);
  const volumeOverlay = useVideoVolumeOverlay(c.volume, c.muted);
  // 区間の詳細調整モーダル。戻る対応は LoopDetailModal 自身が持つ（ここで useBrowserBackDismiss しない）
  const loopDetail = useLoopDetailModal();
  const anyModalOpen = bm.anyModalOpen || variantOpen || settingsOpen || loopDetail.open;
  // 自動一時停止だけはキュータブを除く（次に何が鳴るかを確かめるたびに止まっては困る）
  useVideoAutoPauseOnModal(
    videoRef,
    bm.autoPauseModalOpen || variantOpen || settingsOpen || loopDetail.open
  );
  const rotate = useRotateFullscreen({ suspend: anyModalOpen });
  const onLeave = () => {
    if (pv.pip.active) return;
    if (loadLeaveBehavior() === 'pip' && pv.pip.supported) {
      pv.pip.toggle().catch(() => {});
    }
  };
  const close = useViewerExitGuard(content.id, anyModalOpen, onLeave);
  // 「バックグラウンド再生」: 音声のみの印を付けてから閉じる（設定に関係なくこの 1 回だけ続ける）
  const backgroundPlay = () => {
    pv.continueAsAudioOnly();
    close();
  };
  const selectFile = useVideoFileSwitchNavigation(content.id, () => bm.setListOpen(false));
  const selectVariant = useVariantSwitchNavigation(() => setVariantOpen(false));

  useVideoKeyboard(
    {
      'toggle-play': c.togglePlay,
      'seek-back': () => c.seekBy(-5),
      'seek-fwd': () => c.seekBy(5),
      'seek-back-long': () => c.seekBy(-10),
      'seek-fwd-long': () => c.seekBy(10),
      'volume-up': () => stepVolume(1),
      'volume-down': () => stepVolume(-1),
      'frame-back': () => stepFrame(-1),
      'frame-fwd': () => stepFrame(1),
      'rate-down': () => stepRate(-1),
      'rate-up': () => stepRate(1),
      'toggle-fullscreen': toggleFullscreen,
      'toggle-mute': c.toggleMute,
      close
    },
    !anyModalOpen
  );
  useVideoGestures(
    videoRef,
    {
      onSingleTap: () => setBarsVisible((v) => !v),
      onSeek: (dir) => c.seekBy(dir * 10)
    },
    rotate.rotation
  );

  const variantMembers = useMemo(
    () => resolveVariantMembers(content.variantGroup, content.id),
    [content.variantGroup, content.id]
  );
  const viewerTitle = useMemo(
    () =>
      resolveViewerTitle(content.title, content.variantGroup, content.id, content.parentContent),
    [content.title, content.variantGroup, content.id, content.parentContent]
  );

  const dur = c.duration > 0 ? c.duration : (descriptor?.durationMs ?? 0) / 1000;

  const loop = useVideoLoopWiring({
    contentId: content.id,
    fileIndex,
    videoRef,
    c,
    descriptorMode: descriptor?.mode ?? null,
    audioTrackIndex: descriptor?.audioTrack ?? 0,
    fps,
    duration: dur,
    activeLoop: pv.activeLoop,
    enterLoop: pv.enterLoop,
    exitLoopTo: pv.exitLoopTo,
    abandonedLoops: pv.abandonedLoops,
    loopIteration: pv.loopIteration,
    setSwitchTarget
  });
  const nav = useVideoTrackNav({
    fileCount: content.files.length,
    fileIndex,
    currentTime: c.currentTime,
    duration: dur,
    seek: c.seek,
    searchParams,
    setSearchParams
  });
  const currentFile = content.files[fileIndex];
  // 単一ファイルでもチップを表示してギャラリーへのエントリポイントを提供
  const fileChip = currentFile ? { onOpen: () => bm.openList('files') } : undefined;
  const displayC = reloading
    ? { ...c, currentTime: switchTarget, duration: dur }
    : { ...c, duration: dur };
  const loading = !descriptor || reloading || c.seeking || (c.buffering && c.intendPlay);

  return {
    error,
    loading,
    c: displayC,
    speedOverlay,
    volumeOverlay,
    fps,
    fileIndex,
    quality: shownQuality(defaultQuality, descriptor?.qualities ?? []),
    qualities: descriptor?.qualities ?? [],
    changeQuality,
    audio: {
      tracks: descriptor?.audioTracks ?? [],
      current: descriptor?.audioTrack ?? null,
      onChange: changeAudioTrack
    },
    isFullscreen,
    toggleFullscreen,
    bm,
    ma,
    barsVisible,
    setBarsVisible,
    close,
    backgroundPlay,
    nav,
    selectFile,
    fileChip,
    variantOpen,
    setVariantOpen,
    selectVariant,
    variantMembers,
    viewerTitle,
    gotoBookmark: (ms: number) => c.seek(ms / 1000),
    settingsOpen,
    setSettingsOpen,
    rotate,
    pip: pv.pip,
    loop,
    loopDetail
  };
}
