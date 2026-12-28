/**
 * 責務: アプリシェル（AppLayout）を包む Provider の入れ子と、アプリ全体で 1 つだけ置く部品。
 * 利用元: AppLayout
 * 注意: 入れ子の順に意味がある。重ねて再生はメイン（音声キュー / 動画セッション）の
 *       Context を読むので両 Provider の内側。
 */
import type { ReactNode, RefObject } from 'react';
import { ContentListEditDialogHost } from './components/contents/ContentListEditDialogHost';
import { PlaylistEditDialogHost } from './components/playlist/PlaylistEditDialogHost';
import { BookmarkListDialogHost } from './components/bookmarkList/BookmarkListDialogHost';
import { CurrentContentProvider } from './contexts/CurrentContentProvider';
import { PersistentVideoProvider } from './contexts/PersistentVideoProvider';
import { PersistentAudioProvider } from './contexts/PersistentAudioProvider';
import { OverlayPlaybackProvider } from './contexts/OverlayPlaybackProvider';
import { ContentSelectionProvider } from './contexts/ContentSelectionProvider';
import { AppLayoutRefsContext } from './contexts/AppLayoutRefsContext';
import { MediaSessionBridge } from './components/MediaSessionBridge';
import { ServerEventsBridge } from './components/ServerEventsBridge';

interface Props {
  sidebarRef: RefObject<HTMLElement | null>;
  headerRef: RefObject<HTMLElement | null>;
  children: ReactNode;
}

export function AppProviders({ sidebarRef, headerRef, children }: Props) {
  return (
    <PersistentVideoProvider>
      <PersistentAudioProvider>
        <OverlayPlaybackProvider>
          {/* OS メディアコントロールの唯一の書き手。動画/音声の所有権をここで決める */}
          <MediaSessionBridge />
          {/* サーバーの合図（SSE）の接続と、合図で取り直す購読。admin のときだけ繋ぐ */}
          <ServerEventsBridge />
          <AppLayoutRefsContext.Provider value={{ sidebarRef, headerRef }}>
            <CurrentContentProvider>
              <ContentSelectionProvider>
                {children}
                {/* マイリストの作成 / 編集ダイアログはアプリ全体で1つ。メニューやカードの中に
                  置くと Radix のメニューやカードのアンマウントと同時に消えるため
                  （contentListDialogStore の JSDoc を参照）。マイリスト取得の発火点も兼ねる */}
                <ContentListEditDialogHost />
                <PlaylistEditDialogHost />
                <BookmarkListDialogHost />
              </ContentSelectionProvider>
            </CurrentContentProvider>
          </AppLayoutRefsContext.Provider>
        </OverlayPlaybackProvider>
      </PersistentAudioProvider>
    </PersistentVideoProvider>
  );
}
