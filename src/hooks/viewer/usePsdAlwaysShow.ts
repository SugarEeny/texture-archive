/**
 * 責務: 「PSD ファイルを常に表示する」設定フラグの永続化（端末ごと）
 * 利用元: useViewerOrchestrator（usePsdPageReveal への alwaysShow 引数）/
 *        ViewerSettingsPanel（画像ビューア設定のスイッチ）
 * 依存: safeLocalStorage（例外安全な localStorage ラッパー。getSnapshot 内で使うため
 *       プライベートモード等の Storage 例外でも throw しない）
 * 注意: 端末固有設定のため localStorage のみに保存（サーバー settings.json には保存しない）。
 *       既定は OFF（キー不存在または "true" 以外はすべて false）。設定ダイアログと
 *       ビューアー本体（useViewerOrchestrator）が同一タブ内で同時にマウントされ得るため
 *       （開き直さずに反映させたい）、useState ではなく useSyncExternalStore で
 *       全インスタンス間を live 同期する（useAudioResumeEnabled と同じ形）。
 *       getSnapshot はモジュールレベルキャッシュを返す（毎レンダーの localStorage 読みを回避）。
 *       テストは resetPsdAlwaysShowForTest() でキャッシュを初期化すること。
 */
import { useSyncExternalStore } from 'react';
import { safeGetItem, safeSetItem } from '../../utils/safeLocalStorage';

const LS_KEY = 'ta:viewer:psdAlwaysShow';

export interface UsePsdAlwaysShowReturn {
  alwaysShow: boolean;
  setAlwaysShow: (v: boolean) => void;
}

type Listener = () => void;
const listeners = new Set<Listener>();

// getSnapshot はコンシューマの毎レンダーで呼ばれるため、localStorage 読みは初回のみ行い
// 以降はモジュールレベルキャッシュを返す（更新は setAlwaysShow 経由でのみ発生する前提）
let cached: boolean | null = null;

// キーが存在しない（null）か "true" 以外の値なら false（既定 OFF）
function getSnapshot(): boolean {
  if (cached === null) cached = safeGetItem(LS_KEY) === 'true';
  return cached;
}

function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** テスト専用: モジュールレベルキャッシュを破棄して localStorage から再読込させる */
export function resetPsdAlwaysShowForTest(): void {
  cached = null;
}

export function usePsdAlwaysShow(): UsePsdAlwaysShowReturn {
  const alwaysShow = useSyncExternalStore(subscribe, getSnapshot);
  const setAlwaysShow = (v: boolean) => {
    cached = v;
    safeSetItem(LS_KEY, String(v));
    listeners.forEach((l) => l());
  };
  return { alwaysShow, setAlwaysShow };
}
