/**
 * 責務: サーバーの合図（SSE）と接続状態に合わせて、取り込みの件数を取り直す
 * 利用元: ServerEventsBridge
 * 依存: useServerEvents / inboxCountsStore
 * 注意: inbox の合図 → refresh（世代を進めて必ず取り直す）。
 *       open / lost → revalidate（繋ぎ直した間に取りこぼした分を拾う。取得中なら相乗り）。
 *       lost の原因がセッション切れでも見分けない — 取り直しが 401 になれば apiFetch 経由で
 *       AuthProvider が user を null にする。enabled=false の間は購読しない。
 */
import { useServerEvent, useServerEventsStatus } from '../useServerEvents';
import { refreshInboxCounts, revalidateInboxCounts } from '../../utils/inboxCountsStore';

export function useInboxCountsLiveSync(enabled: boolean): void {
  useServerEvent(
    'inbox',
    () => {
      void refreshInboxCounts();
    },
    enabled
  );
  useServerEventsStatus(() => {
    void revalidateInboxCounts();
  }, enabled);
}
