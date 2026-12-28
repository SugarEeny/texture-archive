import { useCallback, useSyncExternalStore } from 'react';
import { useOverlayActions, useOverlayState } from '../../contexts/OverlayPlaybackContext';

/**
 * 層のどれか 1 本でも鳴っているか。play / pause だけを購読する（timeupdate は見ない）。
 * 利用元: OverlayLayerList の「全体を一時停止 ⇄ 再開」
 */
export function useOverlayLayersPlaying(): boolean {
  const { layers } = useOverlayState();
  const { getLayerElementRef } = useOverlayActions();
  const subscribe = useCallback(
    (notify: () => void) => {
      const els = layers.map((l) => getLayerElementRef(l.id).current);
      els.forEach((el) => {
        el?.addEventListener('play', notify);
        el?.addEventListener('pause', notify);
      });
      return () =>
        els.forEach((el) => {
          el?.removeEventListener('play', notify);
          el?.removeEventListener('pause', notify);
        });
    },
    [layers, getLayerElementRef]
  );
  const getSnapshot = useCallback(
    () => layers.some((l) => getLayerElementRef(l.id).current?.paused === false),
    [layers, getLayerElementRef]
  );
  return useSyncExternalStore(subscribe, getSnapshot);
}
