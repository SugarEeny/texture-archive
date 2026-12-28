/**
 * 責務: ビューアーの上下のバーが出ているかを、ビューアーの外（ContentsReadPage に重ねる帯）へ知らせる
 *       モジュールレベルのストア。
 * 利用元: 画像・動画・文章のビューアー本体（知らせる側）/ BookmarkListPlaybackLayer（読む側）
 * 依存: React useSyncExternalStore / useEffect
 * 注意: 既定は「出ている」。知らせる側がアンマウントしたら既定へ戻す（バーを隠さない音声などで、
 *       前のビューアーの「隠れている」が残らないように）。
 */
import { useEffect, useSyncExternalStore } from 'react';

let visible = true;
const listeners = new Set<() => void>();

function set(next: boolean): void {
  if (visible === next) return;
  visible = next;
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const getSnapshot = () => visible;

/** ビューアー本体から、いまのバーの表示状態を知らせる */
export function usePublishViewerBarsVisible(barsVisible: boolean): void {
  useEffect(() => {
    set(barsVisible);
  }, [barsVisible]);
  useEffect(() => () => set(true), []);
}

/** いまのバーの表示状態（どのビューアーも知らせていなければ true） */
export function useViewerBarsVisible(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

export function resetViewerBarsVisibleForTest(): void {
  visible = true;
  listeners.clear();
}
