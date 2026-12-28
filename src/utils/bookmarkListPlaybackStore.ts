/**
 * 責務: ブックマークリストの連続再生の手順と現在位置を持つ、モジュールレベルのストア。
 * 利用元: useBookmarkListPlaybackControls / 帯を重ねるページ
 * 依存: utils/bookmarkListPlayback（PlaybackStep）/ React useSyncExternalStore
 * 注意: 保存しない（再読み込みで消える）。getSnapshot はキャッシュ値を返すだけ。
 *       各操作は遷移先の step を返し、遷移（navigate）は呼び出し側が行う。
 */
import { useSyncExternalStore } from 'react';
import type { BookmarkListKindFilter } from '../components/bookmarkList/bookmarkListEntry';
import type { PlaybackStep } from './bookmarkListPlayback';

export interface BookmarkListPlaybackState {
  listId: number;
  listName: string;
  filter: BookmarkListKindFilter;
  steps: PlaybackStep[];
  index: number;
}

export interface StartPlaybackArgs {
  listId: number;
  listName: string;
  filter: BookmarkListKindFilter;
  steps: PlaybackStep[];
  index?: number;
}

let state: BookmarkListPlaybackState | null = null;
const listeners = new Set<() => void>();

function set(next: BookmarkListPlaybackState | null): void {
  state = next;
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const getSnapshot = () => state;

export function startPlayback(args: StartPlaybackArgs): PlaybackStep | null {
  if (args.steps.length === 0) return null;
  const index = Math.min(Math.max(args.index ?? 0, 0), args.steps.length - 1);
  set({ ...args, index });
  return args.steps[index];
}

export function nextStep(): PlaybackStep | null {
  if (!state) return null;
  if (state.index >= state.steps.length - 1) {
    set(null);
    return null;
  }
  const index = state.index + 1;
  set({ ...state, index });
  return state.steps[index];
}

export function prevStep(): PlaybackStep | null {
  if (!state) return null;
  const index = Math.max(state.index - 1, 0);
  if (index !== state.index) set({ ...state, index });
  return state.steps[index];
}

export function endPlayback(): void {
  if (state) set(null);
}

/** いまの状態（購読しない読み取り） */
export const getBookmarkListPlaybackSnapshot = getSnapshot;

export function useBookmarkListPlayback(): BookmarkListPlaybackState | null {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

export function resetBookmarkListPlaybackForTest(): void {
  state = null;
  listeners.clear();
}
