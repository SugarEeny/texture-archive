/**
 * 責務: 「モーダルを開いたら自動で一時停止する」設定フラグの永続化
 * 利用元: useVideoAutoPauseOnModal / VideoSettingsPanel
 * 依存: safeLocalStorage（例外安全な localStorage ラッパー。getSnapshot 内で使うため
 *       プライベートモード等の Storage 例外でも throw しない）
 * 注意: 端末固有 UX 設定のため localStorage のみに保存（サーバー settings.json には保存しない）。
 *       デフォルトは ON（キーが存在しない場合は true）。
 *       設定モーダル（VideoSettingsPanel）とビューアー本体（useVideoAutoPauseOnModal）が
 *       同一タブ内で同時にマウントされ得るため、useState ではなく useSyncExternalStore で
 *       全インスタンス間を live 同期する（片方のトグルがもう片方にすぐ反映されないと、
 *       同一動画を見ている最中に設定を変えても効果が出ない不具合になる）。
 *       getSnapshot はモジュールレベルキャッシュを返す（毎レンダーの localStorage 読みを回避）。
 *       テストは resetVideoPauseOnModalForTest() でキャッシュを初期化すること。
 */
import { useSyncExternalStore } from 'react';
import { safeGetItem, safeSetItem } from '../../utils/safeLocalStorage';

const LS_KEY = 'ta:video:pauseOnModal';

export interface UseVideoPauseOnModalReturn {
  pauseOnModal: boolean;
  setPauseOnModal: (v: boolean) => void;
}

type Listener = () => void;
const listeners = new Set<Listener>();

// getSnapshot はコンシューマの毎レンダーで呼ばれるため、localStorage 読みは初回のみ行い
// 以降はモジュールレベルキャッシュを返す（更新は setPauseOnModal 経由でのみ発生する前提）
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
export function resetVideoPauseOnModalForTest(): void {
  cached = null;
}

export function useVideoPauseOnModal(): UseVideoPauseOnModalReturn {
  const pauseOnModal = useSyncExternalStore(subscribe, getSnapshot);
  const setPauseOnModal = (v: boolean) => {
    cached = v;
    safeSetItem(LS_KEY, String(v));
    listeners.forEach((l) => l());
  };
  return { pauseOnModal, setPauseOnModal };
}
