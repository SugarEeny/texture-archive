/**
 * 責務: サーバーからの合図（SSE）と接続状態を、コンポーネントのマウント中だけ購読する
 * 利用元: useInboxCountsLiveSync など、合図で取り直す側
 * 依存: serverEventsStore
 * 注意: 接続の開閉は ServerEventsBridge だけが行う。ここは購読のみで、繋がっていなくても安全。
 *       cb は useEffectEvent で最新を保つので、呼び出し側は useCallback しなくてよい（購読はマウント中ずっと同じ）。
 */
import { useEffect, useEffectEvent } from 'react';
import type { ServerEventName, ServerEventPayload } from '../types/serverEvents';
import {
  subscribeServerEvent,
  subscribeServerEventsStatus,
  type ServerEventsStatus
} from '../utils/serverEventsStore';

export function useServerEvent(
  name: ServerEventName,
  cb: (payload: ServerEventPayload) => void,
  enabled = true
): void {
  const onEvent = useEffectEvent(cb);
  useEffect(() => {
    if (!enabled) return;
    return subscribeServerEvent(name, (payload) => onEvent(payload));
  }, [name, enabled]);
}

export function useServerEventsStatus(
  cb: (status: ServerEventsStatus) => void,
  enabled = true
): void {
  const onStatus = useEffectEvent(cb);
  useEffect(() => {
    if (!enabled) return;
    return subscribeServerEventsStatus((s) => onStatus(s));
  }, [enabled]);
}
