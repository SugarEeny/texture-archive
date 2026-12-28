import { describe, it, expect, beforeEach } from 'vitest';
import {
  getVideoListPanel,
  setVideoListPanel,
  enterVideoViewer,
  subscribeVideoListPanel,
  resetVideoListPanelForTest
} from './videoListPanelStore';

beforeEach(() => resetVideoListPanelForTest());

describe('videoListPanelStore', () => {
  it('開閉とタブを保持する', () => {
    setVideoListPanel({ open: true, tab: 'bookmarks' });
    expect(getVideoListPanel()).toEqual({ open: true, tab: 'bookmarks' });
  });

  it('同じ値なら購読者へ通知しない', () => {
    setVideoListPanel({ open: true, tab: 'queue' });
    let calls = 0;
    const unsub = subscribeVideoListPanel(() => (calls += 1));
    setVideoListPanel({ open: true, tab: 'queue' });
    expect(calls).toBe(0);
    setVideoListPanel({ open: false, tab: 'queue' });
    expect(calls).toBe(1);
    unsub();
  });

  /**
   * キューが作品を跨いで前進するとビューアーごと作り直される。キュータブまで畳むと
   * 「次は何が鳴るか」を見ていた手元が曲送りのたびに消える。
   */
  it('ビューアー再入場でもキュータブは開いたまま残す', () => {
    setVideoListPanel({ open: true, tab: 'queue' });
    enterVideoViewer();
    expect(getVideoListPanel()).toEqual({ open: true, tab: 'queue' });
  });

  // ファイル一覧とブックマークは作品ごとの中身。別の作品で開いたままだと事故に見える
  it('ビューアー再入場でファイル一覧・ブックマークは閉じる', () => {
    setVideoListPanel({ open: true, tab: 'files' });
    enterVideoViewer();
    expect(getVideoListPanel()).toEqual({ open: false, tab: 'files' });

    setVideoListPanel({ open: true, tab: 'bookmarks' });
    enterVideoViewer();
    expect(getVideoListPanel().open).toBe(false);
  });
});
