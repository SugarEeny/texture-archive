/**
 * タッチサーフェス（pointer: coarse かつ幅 < 1024px）かどうかを返すフック。
 *
 * ビューアーでは 3〜4 インスタンスが同時マウントされるため、
 * resize / matchMedia change のリスナーはモジュールレベルで 1 組だけ共有し、
 * useSyncExternalStore で全インスタンスに配信する
 * （パターン参考: src/hooks/viewer/useVideoPauseOnModal.ts）。
 * リスナーは最初の購読者で attach し、購読者が 0 になったら detach する。
 */
import { useSyncExternalStore } from 'react';

const TABLET_WIDTH = 1024;

function isTouchSurface(): boolean {
  return matchMedia('(pointer: coarse)').matches && window.innerWidth < TABLET_WIDTH;
}

type Listener = () => void;
const listeners = new Set<Listener>();

/** リスナー attach 中のみ有効なキャッシュ値（未 attach 時は都度計算） */
let cachedValue = false;
/** attach 中の MediaQueryList（detach 時にリスナー解除するため保持） */
let activeMql: MediaQueryList | null = null;

function notifyAll(): void {
  listeners.forEach((l) => l());
}

function onResize(): void {
  const next = isTouchSurface();
  if (next !== cachedValue) {
    cachedValue = next;
    notifyAll();
  }
}

function onMqlChange(e: { matches: boolean }): void {
  const next = e.matches && window.innerWidth < TABLET_WIDTH;
  if (next !== cachedValue) {
    cachedValue = next;
    notifyAll();
  }
}

function attach(): void {
  cachedValue = isTouchSurface();
  activeMql = matchMedia('(pointer: coarse)');
  window.addEventListener('resize', onResize);
  activeMql.addEventListener('change', onMqlChange);
}

function detach(): void {
  window.removeEventListener('resize', onResize);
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
  return activeMql ? cachedValue : isTouchSurface();
}

export function useTouchSurface(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot);
}
