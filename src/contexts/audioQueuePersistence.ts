import type { AudioQueueItem } from '../utils/audioQueue';
import type { RepeatMode } from './PersistentAudioContext';
import { logger } from '../utils/logger';

/**
 * 統合キュー（音声 + 動画）の保存先。**旧 `ta:audioQueue` は読まない**。
 * 旧形式の項目は kind を持たず、装置の振り分けが全て音声側へ落ちて動画作品が
 * 音声エンドポイントを叩くため。sessionStorage はタブを閉じれば消えるので、
 * デプロイ直後の1回だけキューが空になるのを許容する。
 */
export const STORAGE_KEY = 'ta:playQueue';
export const REPEAT_STORAGE_KEY = 'ta:audio:repeatMode';

interface PersistedAudioQueue {
  queue: AudioQueueItem[];
  currentIndex: number;
}

const EMPTY: PersistedAudioQueue = { queue: [], currentIndex: -1 };

/**
 * 復元した項目が使える形か。**kind が無い行は捨てる** — 装置の振り分けが
 * 全て音声側へ落ちて動画作品が音声エンドポイントを叩くため（旧形式の残骸や、
 * 手で書き換えられた sessionStorage が流れ込む経路を型では塞げない）。
 */
function isUsableItem(item: unknown): item is AudioQueueItem {
  if (typeof item !== 'object' || item === null) return false;
  const i = item as Partial<AudioQueueItem>;
  return (
    typeof i.contentId === 'number' &&
    typeof i.fileIndex === 'number' &&
    (i.kind === 'audio' || i.kind === 'video')
  );
}

/**
 * sessionStorage からキューを復元する。壊れたデータ・範囲外 currentIndex は安全側に丸める。
 * 復元は「キューの見た目」だけで、再生は開始しない（自動再生ポリシー）。
 *
 * **使えない項目は落としてから currentIndex を丸める**。落とした後の長さで判定しないと、
 * 範囲外を指したまま復元されて再生が始まらない。
 */
export function loadPersistedAudioQueue(): PersistedAudioQueue {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...EMPTY };
    const data = JSON.parse(raw) as PersistedAudioQueue;
    if (!Array.isArray(data.queue)) return { ...EMPTY };
    const queue = data.queue.filter(isUsableItem);
    if (queue.length === 0) return { ...EMPTY };
    const idx =
      Number.isInteger(data.currentIndex) &&
      data.currentIndex >= 0 &&
      data.currentIndex < queue.length
        ? data.currentIndex
        : 0;
    return { queue, currentIndex: idx };
  } catch {
    return { ...EMPTY };
  }
}

export function savePersistedAudioQueue(queue: AudioQueueItem[], currentIndex: number): void {
  try {
    if (queue.length === 0) {
      sessionStorage.removeItem(STORAGE_KEY);
      return;
    }
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ queue, currentIndex }));
  } catch (e) {
    // private モード等の Storage 例外ではキューをメモリ上で動かし続ける（致命傷ではない）。
    // ただし握り潰さず記録する — 上限 500 トラックで 100-150KB になるので、
    // 容量超過だと「保存されないままリロードでキューが消える」が無言で起きる
    logger.warn('playQueue', 'キューを保存できませんでした', {
      length: queue.length,
      error: e instanceof Error ? e.message : String(e)
    });
  }
}

/**
 * リピートモードは localStorage 保存（キューと異なりブラウザを閉じても引き継ぐ既定値として扱う）。
 * 設定画面での変更とプレイヤー内循環ボタンの変更は同じ値を共有する。
 */
export function loadPersistedRepeatMode(): RepeatMode {
  try {
    const raw = localStorage.getItem(REPEAT_STORAGE_KEY);
    return raw === 'one' || raw === 'all' ? raw : 'none';
  } catch {
    return 'none';
  }
}

export function savePersistedRepeatMode(mode: RepeatMode): void {
  try {
    localStorage.setItem(REPEAT_STORAGE_KEY, mode);
  } catch {
    // Storage 例外は無視
  }
}
