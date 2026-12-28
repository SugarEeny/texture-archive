/**
 * 責務: 主たる入力がホバーできない端末（タッチ端末）かどうか（`(hover: none)`）を返す。
 * 利用元: SwipeActionRow（タッチ端末だけ左スワイプで操作ボタンを出す）
 * 依存: window.matchMedia
 * 注意: 画面幅ではなく入力方式の判定。jsdom の既定モックは false（= ホバーできる）を返す。
 */
import { useSyncExternalStore } from 'react';

const QUERY = '(hover: none)';

function subscribe(listener: () => void): () => void {
  const mql = matchMedia(QUERY);
  mql.addEventListener('change', listener);
  return () => mql.removeEventListener('change', listener);
}

function getSnapshot(): boolean {
  return matchMedia(QUERY).matches;
}

export function useHoverNone(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot);
}
