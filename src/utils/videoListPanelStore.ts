import { useSyncExternalStore } from 'react';

/**
 * 動画ビューアーのギャラリーモーダル（ファイル / ブックマーク / キュー）の開閉とタブ。
 *
 * **なぜコンポーネントの state ではなくモジュールに置くか**: キューが作品を跨いで前進すると
 * ルートが変わり VideoViewerBody ごと作り直される。state だと開いていたパネルがそのたびに
 * 畳まれ、「次は何が鳴るか」を見ていた利用者の手元が毎回消える。
 *
 * ただし**開いたまま持ち越すのはキュータブだけ**。ファイル一覧やブックマークは作品ごとの
 * 中身なので、別の作品を開いた時に前の作品の一覧が開いているのは事故に見える。
 */
export type VideoListTab = 'files' | 'bookmarks' | 'queue';

interface VideoListPanelState {
  open: boolean;
  tab: VideoListTab;
}

let state: VideoListPanelState = { open: false, tab: 'files' };
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

export function subscribeVideoListPanel(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getVideoListPanel(): VideoListPanelState {
  return state;
}

export function setVideoListPanel(next: VideoListPanelState) {
  if (state.open === next.open && state.tab === next.tab) return;
  state = next;
  emit();
}

/**
 * ビューアーのマウント時に呼ぶ。キュータブ以外は閉じた状態から始める
 * （作品ごとの一覧が別の作品で開いたままになるのを防ぐ）。
 */
export function enterVideoViewer() {
  if (state.tab !== 'queue') setVideoListPanel({ open: false, tab: state.tab });
}

export function useVideoListPanel(): VideoListPanelState {
  return useSyncExternalStore(subscribeVideoListPanel, getVideoListPanel);
}

export function resetVideoListPanelForTest() {
  state = { open: false, tab: 'files' };
  emit();
}
