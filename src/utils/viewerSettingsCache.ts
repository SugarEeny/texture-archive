/**
 * 責務: GET /settings/viewer のモジュールレベル in-flight Promise キャッシュ（多重フェッチの dedup）
 * 利用元: useViewerSettings / useAllViewerSettings / useDocumentViewerSettings
 * 依存: api.getViewerSettings / api.putViewerSettings
 * 注意: ファイル由来のデータではないため無効化戦略や LRU は不要（同時マウントの dedup が目的）。
 *       reject した Promise はキャッシュに残さない（再マウントで再試行できるようにする。
 *       破棄は保存する元 Promise と別参照の catch で行い unhandled rejection も防ぐ）。
 *       保存成功時はキャッシュを保存値の resolved Promise へ更新する
 *       （怠ると設定変更が次回マウントで巻き戻る）。
 */
import { api } from '../services/api';
import type { ViewerSettings } from '../types/viewer';

let cache: Promise<ViewerSettings> | null = null;

/** ビューアー設定を取得する。進行中/解決済みの取得があれば同じ Promise を共有する */
export function fetchViewerSettings(): Promise<ViewerSettings> {
  if (!cache) {
    const p = api.getViewerSettings();
    p.catch(() => {
      // 失敗した Promise をキャッシュに残さない（保存で置き換え済みなら触らない）
      if (cache === p) cache = null;
    });
    cache = p;
  }
  return cache;
}

/** ビューアー設定を保存し、成功したらキャッシュを保存値へ更新して保存値を返す */
export async function saveViewerSettings(next: ViewerSettings): Promise<ViewerSettings> {
  const saved = await api.putViewerSettings(next);
  cache = Promise.resolve(saved);
  return saved;
}

/**
 * キャッシュを破棄する。ビューア設定は v15 でユーザー個人の設定になったため、
 * ユーザー切替時（login / logout）にも呼ぶ必要がある（userScopedCaches 経由）。
 */
export function invalidateViewerSettingsCache(): void {
  cache = null;
}

/** テスト専用: モジュールレベルキャッシュを破棄する */
export function resetViewerSettingsCacheForTest(): void {
  invalidateViewerSettingsCache();
}
