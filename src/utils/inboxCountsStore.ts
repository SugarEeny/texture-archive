/**
 * 責務: 取り込みの種類ごとの「まだ片付いていない件数」の単一ストア。useSyncExternalStore で配信する
 * 利用元: useInboxCounts / useInboxCountsSnapshot（サイドバー・ヘッダー・取り込みの各ページ）
 * 依存: api.getInboxCounts / logger
 * 注意: 補助情報なので取得の失敗は logger に残すだけで、前の値（無ければ null）を保つ。
 *       取得は in-flight Promise を共有し、reject した Promise は残さない（customViewsStore と同型）。
 *       世代カウンタ: refresh / invalidate で世代を進め、それ以前に始まった取得の結果は書き戻さない
 *       （docs/lessons.md「キャッシュの無効化は走行中の取得が古い値を書き戻すところまで止める」）。
 *       getSnapshot は値を返すだけで通信しない（null = 未取得）。
 */
import { api } from '../services/api';
import type { InboxCountsResponse } from '../services/api/inboxPlansApi';
import { logger } from './logger';

let listeners = new Set<() => void>();
let value: InboxCountsResponse | null = null;
let inflight: Promise<void> | null = null;
let generation = 0;

function emit(): void {
  for (const l of listeners) l();
}

function startFetch(): Promise<void> {
  const myGen = generation;
  const p: Promise<void> = api
    .getInboxCounts()
    .then((counts) => {
      if (myGen !== generation) return;
      value = counts;
      emit();
    })
    .catch((err: unknown) => {
      logger.warn('inbox', '取り込みの件数を取得できませんでした', { err });
    })
    .finally(() => {
      if (inflight === p) inflight = null;
    });
  inflight = p;
  return p;
}

export function subscribeInboxCounts(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** いま保持している件数。null は「まだ取得していない」 */
export function getInboxCountsSnapshot(): InboxCountsResponse | null {
  return value;
}

/** 取得済み or 取得中なら通信しない */
export function ensureInboxCountsLoaded(): Promise<void> {
  if (value !== null) return Promise.resolve();
  return inflight ?? startFetch();
}

/** 取得中ならその通信に相乗りし、そうでなければ取り直す */
export function revalidateInboxCounts(): Promise<void> {
  return inflight ?? startFetch();
}

/** 世代を進めて必ず取り直す。これより前に始まった取得の結果は書き戻さない。失敗時は前の値を保つ */
export function refreshInboxCounts(): Promise<void> {
  generation += 1;
  inflight = null;
  return startFetch();
}

/** 件数を捨てて次回参照時に取り直させる（ユーザー切替時。userScopedCaches 経由） */
export function invalidateInboxCounts(): void {
  generation += 1;
  value = null;
  inflight = null;
  emit();
}

/** テスト専用: モジュールレベルの状態を初期化する */
export function resetInboxCountsForTest(): void {
  listeners = new Set();
  value = null;
  inflight = null;
  generation += 1;
}

/** テスト専用: 取得済みの状態を作る */
export function seedInboxCountsForTest(counts: InboxCountsResponse): void {
  value = counts;
  emit();
}
