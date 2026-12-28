/**
 * 責務: 音楽ビューアーの合成。URL クエリ（?file/?t/?restart）を解釈して再生キューへ
 *       セッションを開き、キュー状態・コントローラ・派生表示状態（混在判定）・離脱ガード・キーボード操作・モーダル（設定/バリアント/モーメント情報）の
 *       開閉状態とバリアント切替・モーメント編集（しおり＋評価/タグ）を束ねて返す。
 * 利用元: AudioViewerBody（左パネル・キュー印の表示用 props は useAudioNowPlaying が別に作る）
 * 依存: useAudioQueue / useAudioPlayer（PersistentAudioProvider）/ useViewerExitGuard /
 *       useVideoKeyboard / useBrowserBackDismiss / useVariantSwitchNavigation /
 *       variantDisplay（resolveVariantMembers / resolveViewerTitle）/ audioQueue 純関数 /
 *       useVideoMomentAnnotations（種別非依存で流用）/ useMomentEditor（しおり・注釈の中核）/
 *       useLoopRange（種別非依存で流用。A-B 区間リピート）
 * 注意: 再生の実体はアプリレベルの PersistentAudioProvider が保持するため、このフックは
 *       route-local な合成のみ行う。ビューアーを閉じても再生は止めない（意図仕様）。
 *       playContent は「同一 contentId が既にキューにあれば置換せずジャンプ」するため、
 *       キューに追加済みの作品を開いてもキューは消えない。
 *       useViewerExitGuard には anyModalOpen を渡す（モーダル open 中のブラウザ戻るは
 *       useBrowserBackDismiss に委譲。false 固定だとモーダルではなくビューアーごと閉じる）。
 *       variantOpen への useBrowserBackDismiss 登録は必須（useVariantSwitchNavigation が
 *       cleanup の history.go(-1) → popstate を合図に replace navigate するため）。
 *       moment（useMomentEditor）の mediaRef は `q.audioRef`（AudioQueueContext が保持する
 *       永続 <audio>）。fileIndex は URL の `?file` ではなく **今鳴っているトラック**
 *       （`q.currentItem?.fileIndex ?? 0`）を渡す — しおりは「今鳴っている位置」に打つもの
 *       で、URL の初期値には依らないため。他作品が鳴っているとき（`playingOther`）に
 *       しおり導線を隠すのは呼び出し側（AudioViewerBody/AudioViewerHeader）の責務（この
 *       フックの `moment` 自体は常に content.bookmarks を編集対象として保持する）。
 *       moment.infoOpen も useBrowserBackDismiss へ登録し、close へ渡す anyModalOpen 相当
 *       （settingsOpen || variantOpen || moment.infoOpen || loopDetail.open）にも含める。
 *       loopDetail（区間の詳細調整モーダル）はここで useBrowserBackDismiss を登録しない
 *       （LoopDetailModal が closeOnBrowserBack を明示して自分で履歴を積むため、二重になる）。
 *       `jumpToBookmark`（しおり一覧の行クリック）はしおりが打たれたトラックへ
 *       `playContent(..., { fileIndex: bm.fileIndex, startAtMs: bm.positionStart, seek: true })`
 *       で飛ぶ。**`seek: true` は必須**（再生中の同一トラックへの playContent は既定では
 *       無視されるバイパスフラグで、外さないと「今まさに指定した位置」が反映されない）。
 *       moment.toggleTrack / trackBusy は曲単体ブックマークのトグル（左パネル・キュー行・空状態が使う）。
 *       `currentFileIndex` も返す（しおり行の「いま鳴っているトラックか」判定に使う）。
 *       `loop`（useLoopRange）の `resetKey` は `${q.currentItem?.contentId ?? 0}:${currentFileIndex}`
 *       — URL ではなく**今鳴っている項目**で作る。トラック・作品が変わればループは自動解除
 *       される（キューが混在していても他作品へ進んだ瞬間に解除されて残らない）。ループは
 *       ビューアー内だけで有効な一時状態で、ビューアーを閉じれば useLoopRange ごとアンマウント
 *       されて消える（明示的な後始末は書かない）。
 */
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useViewerExitGuard } from './useViewerExitGuard';
import { useVideoKeyboard } from './useVideoKeyboard';
import { useVariantSwitchNavigation } from './useVariantSwitchNavigation';
import { useBrowserBackDismiss } from '../useBrowserBackDismiss';
import { useMomentEditor } from './useMomentEditor';
import { useVideoMomentAnnotations } from './useVideoMomentAnnotations';
import { useLoopRange } from './useLoopRange';
import { useLoopDetailModal } from './useLoopDetailModal';
import { useAudioQueue, useAudioPlayer } from '../../contexts/PersistentAudioContext';
import { isMixedQueue, queueItemsFromDetail } from '../../utils/audioQueue';
import { resolveVariantMembers, resolveViewerTitle } from '../../utils/variantDisplay';
import { nextVolume } from '../../utils/videoInput';
import type { ContentDetail, ContentDetailBookmark } from '../../types/ui';

export function useAudioViewerOrchestrator(content: ContentDetail) {
  const [searchParams] = useSearchParams();
  // ?restart=1 はサーバ進捗の自動再開をスキップして先頭から再生
  const restart = searchParams.get('restart') === '1';
  // ?t=<ms> はカード進捗バーからの明示開始位置（非負整数のみ有効）
  const tParam = searchParams.get('t');
  const startAtMs = tParam != null && /^\d+$/.test(tParam) ? Number(tParam) : undefined;
  // ?file=N は開始トラック（非負整数のみ有効、既定0）
  const fileParam = searchParams.get('file');
  const fileIndex = fileParam != null && /^\d+$/.test(fileParam) ? Number(fileParam) : 0;
  // ?seek=1 はプログレスバー長押し等の明示シーク。再生中の同一トラックでもガードをバイパスする
  const seek = searchParams.get('seek') === '1';

  const q = useAudioQueue();
  const { c, trackError } = useAudioPlayer();
  const { playContent } = q;

  useEffect(() => {
    playContent(queueItemsFromDetail(content), { fileIndex, startAtMs, restart, seek });
  }, [playContent, content, fileIndex, startAtMs, restart, seek]);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [variantOpen, setVariantOpen] = useState(false);
  useBrowserBackDismiss(settingsOpen, () => setSettingsOpen(false));
  useBrowserBackDismiss(variantOpen, () => setVariantOpen(false));

  const ma = useVideoMomentAnnotations(content.id);
  // 今鳴っているトラック（URL の ?file ではない。他作品再生中の絞り込みは呼び出し側の責務）
  const currentFileIndex = q.currentItem?.fileIndex ?? 0;
  const moment = useMomentEditor(content.id, content.bookmarks, q.audioRef, currentFileIndex, ma);
  useBrowserBackDismiss(moment.infoOpen, () => moment.setInfoOpen(false));

  // 区間の詳細調整モーダルの戻る対応は LoopDetailModal（UnifiedModal の closeOnBrowserBack）側が持つ
  const loopDetail = useLoopDetailModal();
  const close = useViewerExitGuard(
    content.id,
    settingsOpen || variantOpen || moment.infoOpen || loopDetail.open
  );
  const selectVariant = useVariantSwitchNavigation(() => setVariantOpen(false));
  const loop = useLoopRange({
    mediaRef: q.audioRef,
    seek: c.seek,
    playing: c.playing,
    duration: c.duration,
    step: 0.1,
    resetKey: `${q.currentItem?.contentId ?? 0}:${currentFileIndex}`
  });
  // しおり一覧の行クリック。しおりのトラック位置へ飛ぶ（seek:true が無いと再生中の
  // 同一トラックでは無視される既存バイパス）
  const jumpToBookmark = (bm: ContentDetailBookmark) => {
    playContent(queueItemsFromDetail(content), {
      fileIndex: bm.fileIndex,
      startAtMs: bm.positionStart,
      seek: true
    });
  };
  const variantMembers = useMemo(
    () => resolveVariantMembers(content.variantGroup, content.id),
    [content.variantGroup, content.id]
  );
  const viewerTitle = useMemo(
    () =>
      resolveViewerTitle(content.title, content.variantGroup, content.id, content.parentContent),
    [content.title, content.variantGroup, content.id, content.parentContent]
  );

  const isMixed = useMemo(() => isMixedQueue(q.queue), [q.queue]);

  useVideoKeyboard({
    'toggle-play': c.togglePlay,
    'seek-back': () => c.seekBy(-5),
    'seek-fwd': () => c.seekBy(5),
    'seek-back-long': () => c.seekBy(-10),
    'seek-fwd-long': () => c.seekBy(10),
    'volume-up': () => c.setVolume(nextVolume(c.volume, 1)),
    'volume-down': () => c.setVolume(nextVolume(c.volume, -1)),
    'toggle-mute': c.toggleMute,
    close
  });

  return {
    q,
    c,
    trackError,
    close,
    isMixed,
    settingsOpen,
    setSettingsOpen,
    variantOpen,
    setVariantOpen,
    variantMembers,
    viewerTitle,
    selectVariant,
    ma,
    moment,
    currentFileIndex,
    jumpToBookmark,
    loop,
    loopDetail
  };
}
