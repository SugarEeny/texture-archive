/**
 * 責務: メインの一時停止 / 再開に、重ねた層の再生を連動させる（設定 ON の時だけ）。
 * 利用元: OverlayPlaybackProvider
 * 依存: AudioQueueContext.audioRef / VideoSessionContext.videoRef（メインの永続要素）・overlayPauseLinkStore
 * 注意: メイン要素の pause / ended / play を effect 内で直接購読する（state にしない = 再レンダーを増やさない）。
 *       曲送りでは pause → play が一瞬で続くため、pause を受けても猶予（PAUSE_GRACE_MS）の間は止めず、
 *       猶予後にメインの要素がどれも止まったままの時だけ層を止める。止めた層の id を覚え、
 *       メインが再開したらその層だけ play する。止めた後にユーザーが自分で再生した層は記憶から外す。
 *       設定を OFF にした瞬間は何もせず記憶を捨てる。
 */
import { useContext, useEffect } from 'react';
import type { RefObject } from 'react';
import { AudioQueueContext } from './PersistentAudioContext';
import { VideoSessionContext } from './PersistentVideoContext';
import { useOverlayPauseLinkSetting } from './overlayPauseLinkStore';

export const PAUSE_GRACE_MS = 300;

export function useOverlayPauseLink(
  elementRefs: RefObject<Map<string, RefObject<HTMLMediaElement | null>>>
): void {
  const { pauseLinkEnabled } = useOverlayPauseLinkSetting();
  const audioRef = useContext(AudioQueueContext)?.audioRef;
  const videoRef = useContext(VideoSessionContext)?.videoRef;

  useEffect(() => {
    if (!pauseLinkEnabled) return;
    const mains = [audioRef?.current, videoRef?.current].filter(
      (el): el is HTMLMediaElement => el != null
    );
    // 連動で止めた層の id → 手動再生の検知を外す関数
    const stopped = new Map<string, () => void>();
    let timer: ReturnType<typeof setTimeout> | null = null;
    let linked = false;

    const forget = (id: string) => {
      stopped.get(id)?.();
      stopped.delete(id);
    };
    const pauseLayers = () => {
      timer = null;
      if (linked || mains.some((m) => !m.paused)) return;
      linked = true;
      for (const [id, ref] of elementRefs.current) {
        const el = ref.current;
        if (!el || el.paused) continue;
        const onManualPlay = () => forget(id);
        el.addEventListener('play', onManualPlay, { once: true });
        stopped.set(id, () => el.removeEventListener('play', onManualPlay));
        el.pause();
      }
    };
    const onMainPause = () => {
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(pauseLayers, PAUSE_GRACE_MS);
    };
    const onMainPlay = () => {
      if (timer !== null) clearTimeout(timer);
      timer = null;
      linked = false;
      const ids = [...stopped.keys()];
      ids.forEach(forget);
      for (const id of ids) {
        const el = elementRefs.current.get(id)?.current;
        if (el?.paused) void el.play().catch(() => {});
      }
    };

    for (const m of mains) {
      m.addEventListener('pause', onMainPause);
      m.addEventListener('ended', onMainPause);
      m.addEventListener('play', onMainPlay);
    }
    return () => {
      if (timer !== null) clearTimeout(timer);
      for (const m of mains) {
        m.removeEventListener('pause', onMainPause);
        m.removeEventListener('ended', onMainPause);
        m.removeEventListener('play', onMainPlay);
      }
      [...stopped.keys()].forEach(forget);
    };
  }, [pauseLinkEnabled, audioRef, videoRef, elementRefs]);
}
