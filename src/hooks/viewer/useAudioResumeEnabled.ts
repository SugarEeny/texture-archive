/**
 * 責務: 「一覧/詳細から曲を開いた時にサーバ進捗から自動再開する」設定フラグの永続化
 * 利用元: useAudioQueueOps（playContent の skipResume 計算）/ AudioSettingsPanel
 * 依存: safeLocalStorage（例外安全な localStorage ラッパー。getSnapshot 内で使うため
 *       プライベートモード等の Storage 例外でも throw しない）
 * 注意: 端末固有 UX 設定のため localStorage のみに保存。デフォルトは ON（キーが存在しない場合は true、
 *       既存の「常に自動再開」挙動を維持）。キュー内切替（next/prev/onEnded/onError）は
 *       この設定に関わらず常に先頭から再生する仕様（QUEUE_ADVANCE_START）で、この設定の対象外。
 *       設定ダイアログとキュー操作（useAudioQueueOps）が同一タブ内で同時にマウントされ得るため、
 *       useState ではなく useSyncExternalStore で全インスタンス間を live 同期する。
 *       getSnapshot はモジュールレベルキャッシュを返す（毎レンダーの localStorage 読みを回避）。
 *       テストは resetAudioResumeEnabledForTest() でキャッシュを初期化すること。
 */
import { useSyncExternalStore } from 'react';
import { safeGetItem, safeSetItem } from '../../utils/safeLocalStorage';

const LS_KEY = 'ta:audio:resumeEnabled';

export interface UseAudioResumeEnabledReturn {
  resumeEnabled: boolean;
  setResumeEnabled: (v: boolean) => void;
}

type Listener = () => void;
const listeners = new Set<Listener>();

// getSnapshot はコンシューマの毎レンダーで呼ばれるため、localStorage 読みは初回のみ行い
// 以降はモジュールレベルキャッシュを返す（更新は setResumeEnabled 経由でのみ発生する前提）
let cached: boolean | null = null;

// キーが存在しない（null）か "true" の場合は true、"false" のみ false
function getSnapshot(): boolean {
  if (cached === null) cached = safeGetItem(LS_KEY) !== 'false';
  return cached;
}

function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** テスト専用: モジュールレベルキャッシュを破棄して localStorage から再読込させる */
export function resetAudioResumeEnabledForTest(): void {
  cached = null;
}

export function useAudioResumeEnabled(): UseAudioResumeEnabledReturn {
  const resumeEnabled = useSyncExternalStore(subscribe, getSnapshot);
  const setResumeEnabled = (v: boolean) => {
    cached = v;
    safeSetItem(LS_KEY, String(v));
    listeners.forEach((l) => l());
  };
  return { resumeEnabled, setResumeEnabled };
}
