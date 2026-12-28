/**
 * 責務: 左スワイプでボタン列が開いている行を、アプリ全体で高々 1 つだけ覚える。
 * 利用元: useRowSwipe / SwipeActionRow
 * 依存: なし（モジュールレベルのストア）
 * 注意: useIsRowSwipeOpen は真偽だけを返すので、再描画は開閉する行だけ。
 *       同じ値への open / 自分でない id の close は通知しない。テストは resetRowSwipeStoreForTest()。
 */
import { useSyncExternalStore } from 'react';

const listeners = new Set<() => void>();
let openId: string | null = null;

function setOpenId(next: string | null): void {
  if (openId === next) return;
  openId = next;
  listeners.forEach((l) => l());
}

export function getOpenRowSwipeId(): string | null {
  return openId;
}

/** id の行を開く。前に開いていた行は閉じた扱いになる */
export function openRowSwipe(id: string): void {
  setOpenId(id);
}

/** id の行が開いている時だけ閉じる */
export function closeRowSwipe(id: string): void {
  if (openId === id) setOpenId(null);
}

export function subscribeRowSwipe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useIsRowSwipeOpen(id: string): boolean {
  return useSyncExternalStore(subscribeRowSwipe, () => openId === id);
}

/** テスト専用: 開いている行を捨てる（購読は残す） */
export function resetRowSwipeStoreForTest(): void {
  openId = null;
}
