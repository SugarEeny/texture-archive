/**
 * ポインタが粗い端末（`(pointer: coarse)` = 指で触る端末）かどうかを返すフック。
 *
 * `useTouchSurface` と違い**幅を見ない**（iPad 横向きのような広いタッチ端末でも true）。
 * 「タッチで操作するか」だけで出し分けたい UI（ギャラリー属性タブの「なぞって選択」トグル）向け。
 * 幅も条件に要るなら `useTouchSurface` を使う。
 *
 * リスナはモジュールレベルで 1 組だけ共有し、useSyncExternalStore で全インスタンスに配信する
 * （作りは useTouchSurface と同じ）。最初の購読者で attach し、購読者が 0 になったら detach する。
 * 購読者 0 で activeMql が null に戻り getSnapshot が都度計算に落ちるので、テスト用の reset は要らない。
 */
import { useSyncExternalStore } from 'react';

const QUERY = '(pointer: coarse)';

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
  activeMql = matchMedia(QUERY);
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
  return activeMql ? cachedValue : matchMedia(QUERY).matches;
}

export function useCoarsePointer(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot);
}
