/**
 * 責務: 画面幅が Tailwind の `md` 未満（SP 幅 = `(width < 48rem)`）かどうかを返す。
 * 利用元: AudioViewerBody（左パネルを PC の縦積み / SP の横並びで描き分ける）
 * 依存: window.matchMedia
 * 注意: CSS の `md:` と同じ境界。DOM を二重に持たず variant を切り替えたいときだけ使う
 *       （見た目だけの切り替えは CSS で行う）。jsdom の既定モックは false（= PC）を返す。
 */
import { useSyncExternalStore } from 'react';

const QUERY = '(width < 48rem)';

function subscribe(listener: () => void): () => void {
  const mql = matchMedia(QUERY);
  mql.addEventListener('change', listener);
  return () => mql.removeEventListener('change', listener);
}

function getSnapshot(): boolean {
  return matchMedia(QUERY).matches;
}

export function useIsMobileLayout(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot);
}
