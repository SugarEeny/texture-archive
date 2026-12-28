/**
 * 責務: 動画固有のモーメント管理（一覧パネルの開閉/タブ・戻るボタン連携・自動一時停止判定・
 *       現在ファイルへの絞り込み）。しおり・注釈の中核状態は useMomentEditor に委譲する。
 * 利用元: VideoViewerBody（→ VideoControlsBar / VideoViewerModals）
 * 依存: useMomentEditor（しおり・注釈の中核）/ useBrowserBackDismiss / videoListPanelStore
 * 注意:
 *   - 情報ボタン＝常に現在フレームへ新規追加。編集は一覧行の鉛筆ボタンから。
 *   - ブラウザ戻るボタンで開いているモーダルだけを閉じる（useBrowserBackDismiss 結合ガード）。
 *   - 一覧→編集遷移（openEdit）では anyModalOpen が true→true のまま変化しないため
 *     ダミー履歴が乱れず、遷移後の戻るボタンはビューアーに戻る。
 *   - 一覧の開閉/タブは**モジュールストア**（videoListPanelStore）に置く。キューが作品を
 *     跨いで前進するとビューアーごと作り直されるため、state だと毎回畳まれてしまう。
 *   - **自動一時停止に使うのは `autoPauseModalOpen`**（キュータブを除いたもの）。
 *     `anyModalOpen` は戻るボタンの結合ガード用で、こちらはキュータブも含む。
 *   - `bookmarks` は現在ファイル（fileIndex）へ絞り込む。中核（useMomentEditor）は絞り込まない
 *     ので、絞り込みはここで行う（音声はトラックを跨いで一覧するため絞り込まない設計にしてある）。
 */
import { useMemo, useEffect } from 'react';
import { useBrowserBackDismiss } from '../useBrowserBackDismiss';
import type { RefObject } from 'react';
import { useMomentEditor } from './useMomentEditor';
import type { ContentDetailBookmark } from '../../types/ui';
import type { useVideoMomentAnnotations } from './useVideoMomentAnnotations';
import {
  useVideoListPanel,
  setVideoListPanel,
  enterVideoViewer,
  type VideoListTab
} from '../../utils/videoListPanelStore';

export function useVideoBookmarkModals(
  contentId: number,
  initial: ContentDetailBookmark[],
  videoRef: RefObject<HTMLVideoElement | null>,
  fileIndex: number,
  ma: ReturnType<typeof useVideoMomentAnnotations>
) {
  const core = useMomentEditor(contentId, initial, videoRef, fileIndex, ma);
  // 現在再生中のファイルのブックマークのみ（シークバーマーカー・一覧・hasAnnotation に使用）
  const bookmarks = useMemo(
    () => core.bookmarks.filter((b) => b.fileIndex === fileIndex),
    [core.bookmarks, fileIndex]
  );
  // 開閉とタブはモジュールストア。キューが作品を跨いで前進しても畳まれないようにする
  const { open: listOpen, tab: listTab } = useVideoListPanel();
  const setListOpen = (open: boolean) => setVideoListPanel({ open, tab: listTab });
  useEffect(enterVideoViewer, []);
  const anyModalOpen = core.infoOpen || listOpen;
  /**
   * 自動一時停止の対象。**キュータブは除く** — 次に何が鳴るかを確かめる操作で
   * 再生が止まると、確かめるたびに再生し直すことになる。
   */
  const autoPauseModalOpen = core.infoOpen || (listOpen && listTab !== 'queue');
  useBrowserBackDismiss(anyModalOpen, () => {
    core.setInfoOpen(false);
    setListOpen(false);
  });

  /** 一覧→編集遷移。一覧を閉じてから編集モードで開く（動画固有の UI 挙動） */
  const openEdit = (bookmark: ContentDetailBookmark) => {
    setListOpen(false);
    core.openEdit(bookmark);
  };

  /** ギャラリーモーダルを開く。tab を指定しない場合は 'files'（動画デフォルト）。 */
  const openList = (tab: VideoListTab = 'files') => setVideoListPanel({ open: true, tab });

  /** ギャラリーのアクティブタブを変更（モーダルは開いたまま）。 */
  const setListTab = (tab: VideoListTab) => setVideoListPanel({ open: listOpen, tab });

  return {
    bookmarks,
    anyModalOpen,
    autoPauseModalOpen,
    infoOpen: core.infoOpen,
    setInfoOpen: core.setInfoOpen,
    listOpen,
    setListOpen,
    listTab,
    setListTab,
    startMs: core.startMs,
    editingBookmark: core.editingBookmark,
    /** openRange で持ち込んだ A-B 区間の終了(ms)。モーダルの範囲初期値に使う */
    initialEndMs: core.initialEndMs,
    openInfo: core.openInfo,
    /** A-B 区間リピートの「しおりとして保存」から呼ぶ（新規モード・範囲で開く） */
    openRange: core.openRange,
    openEdit,
    openList,
    saveMoment: core.saveMoment,
    /** 現在ファイルの指定 ms に点のしおりを足す（編集対象には触れない） */
    addAt: core.addAt,
    deleteMoment: core.deleteMoment
  };
}
