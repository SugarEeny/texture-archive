/**
 * 責務: サーバーの合図（SSE）bookmarkLists でブックマークリスト一覧のストアを取り直す
 * 利用元: ServerEventsBridge
 * 依存: useServerEvent / bookmarkListsStore / clientId / eventOrigin
 * 注意: 自分のタブ発だけの合図は無視する（自分の操作は楽観更新で反映済み）。
 *       未取得ならストア側が何もしない。enabled=false の間は購読しない。
 */
import { useServerEvent } from './useServerEvents';
import { refreshBookmarkLists } from '../utils/bookmarkListsStore';
import { getClientId } from '../utils/clientId';
import { isOwnOnlyEvent } from '../utils/serverEvents/eventOrigin';

export function useBookmarkListsLiveSync(enabled: boolean): void {
  useServerEvent(
    'bookmarkLists',
    (payload) => {
      if (isOwnOnlyEvent(payload, getClientId())) return;
      void refreshBookmarkLists();
    },
    enabled
  );
}
