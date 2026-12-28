/**
 * ビューポートが SP 幅（Tailwind v4 の `max-lg:` と同じ式 `(width < 64rem)`）かどうかを返すフック。
 *
 * `/inbox` のマスター→ディテール切り替え（デザイン案 A）で、一覧と詳細を1画面に並べる（PC）か
 * 一覧か詳細のどちらかだけを出す（SP）かの分岐に使う。
 *
 * リスナはモジュールレベルで1組だけ共有し、useSyncExternalStore で全インスタンスに配信する
 * （作りは useCoarsePointer と同じ）。最初の購読者で attach し、購読者が0になったら detach する。
 * 購読者0で activeMql が null に戻り getSnapshot が都度計算に落ちるので、テスト用の reset は要らない。
 */
import { useSyncExternalStore } from 'react';

export const NARROW_VIEWPORT_QUERY = '(width < 64rem)';

type Listener = () => void;
const listeners = new Set<Listener>();

/** リスナ attach 中のみ有効なキャッシュ値（未 attach 時は都度計算） */
let cachedValue = false;
/** attach 中の MediaQueryList（detach 時にリスナ解除するため保持） */
let activeMql: MediaQueryList | null = null;

function onMqlChange(e: { matches: boolean }): void {
  if (e.matches !== cachedValue) {
    cachedValue = e.matches;
    listeners.forEach((l) => l());
  }
}

function attach(): void {
  activeMql = matchMedia(NARROW_VIEWPORT_QUERY);
  cachedValue = activeMql.matches;
  activeMql.addEventListener('change', onMqlChange);
}

function detach(): void {
  activeMql?.removeEventListener('change', onMqlChange);
  activeMql = null;
}

function subscribe(listener: Listener): () => void {
  if (listeners.size === 0) {
    attach();
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      detach();
    }
  };
}

function getSnapshot(): boolean {
  // subscribe 前（初回レンダー時）はキャッシュが未初期化のため都度計算する
  return activeMql ? cachedValue : matchMedia(NARROW_VIEWPORT_QUERY).matches;
}

export function useIsNarrowViewport(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot);
}
