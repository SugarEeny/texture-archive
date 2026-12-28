/**
 * 責務: 「メインの一時停止に合わせて重ねた再生も止める」設定の永続化
 * 利用元: useOverlayPauseLink / AudioSettingsPanel
 * 依存: safeLocalStorage（getSnapshot 内で使うため例外安全）
 * 注意: 端末ごとの設定なので localStorage のみ。既定は ON（キーが "false" の時だけ OFF。2026-12-05 にユーザー判断で既定を ON へ）。
 *       getSnapshot はモジュールレベルキャッシュを返す。テストは resetOverlayPauseLinkForTest()。
 */
import { useSyncExternalStore } from 'react';
import { safeGetItem, safeSetItem } from '../utils/safeLocalStorage';

const LS_KEY = 'ta:overlay:pauseLink';

const listeners = new Set<() => void>();
let cached: boolean | null = null;

function getSnapshot(): boolean {
  if (cached === null) cached = safeGetItem(LS_KEY) !== 'false';
  return cached;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function setEnabled(v: boolean): void {
  cached = v;
  safeSetItem(LS_KEY, String(v));
  listeners.forEach((l) => l());
}

/** テスト専用: キャッシュを捨てて localStorage から再読込させる */
export function resetOverlayPauseLinkForTest(): void {
  cached = null;
}

export function useOverlayPauseLinkSetting(): {
  pauseLinkEnabled: boolean;
  setPauseLinkEnabled: (v: boolean) => void;
} {
  const pauseLinkEnabled = useSyncExternalStore(subscribe, getSnapshot);
  return { pauseLinkEnabled, setPauseLinkEnabled: setEnabled };
}
