import { useEffect } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useInboxCountsLiveSync } from '../hooks/inbox/useInboxCountsLiveSync';
import { useBookmarkListsLiveSync } from '../hooks/useBookmarkListsLiveSync';
import { disableServerEvents, enableServerEvents } from '../utils/serverEventsStore';

/**
 * サーバーの合図（SSE）の接続をログイン中のあいだ持つ。何も描かない。
 * 取り込みの件数の購読だけは admin の接続にしか合図が来ないので isAdmin のまま。
 * 合図を受けて取り直す購読（件数・ブックマークリスト）もここに集める。
 */
export function ServerEventsBridge() {
  const { user, isAdmin } = useAuth();
  const loggedIn = user !== null;

  useEffect(() => {
    if (!loggedIn) return;
    enableServerEvents();
    return disableServerEvents;
  }, [loggedIn]);

  useInboxCountsLiveSync(isAdmin);
  useBookmarkListsLiveSync(loggedIn);
  return null;
}
