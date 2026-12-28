import { apiFetch } from './apiFetch';
// 境界を跨ぐ型は写さず import する（src/types/contentsView.ts と同じ配慮。
// schema.ts は Node 側 import を持たないため type-only import ならフロントの
// tsconfig 境界を越えても安全）
import type { UploadsSettings } from '../../server/helpers/appSettings/schema';

export type { UploadsSettings };

/**
 * アップロードの安全弁設定（`/api/settings/uploads`）。
 *
 * `api`（services/api.ts の合成クライアント）には載せず、設定画面から直接呼ぶ
 * 単独モジュールにしている（duplicateSettingsApi.ts と同じ形）。
 *
 * GET は表示用に全員可、PUT は admin 限定（403 はサーバーのメッセージをそのまま投げる）。
 */
const BASE = '/api/settings/uploads';

/** サーバーが返す拒否理由（403 等）を優先して伝える */
async function failWith(r: Response, fallback: string): Promise<never> {
  const body = await r.json().catch(() => ({}));
  throw new Error((body as { error?: string }).error || fallback);
}

export async function getUploadSettings(): Promise<UploadsSettings> {
  const r = await apiFetch(BASE);
  if (!r.ok) await failWith(r, 'アップロード設定の取得に失敗しました');
  return r.json();
}

/** **丸ごと差し替え**（部分送信は送らなかったキーがサーバー既定へ戻る） */
export async function putUploadSettings(settings: UploadsSettings): Promise<UploadsSettings> {
  const r = await apiFetch(BASE, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(settings)
  });
  if (!r.ok) await failWith(r, 'アップロード設定の保存に失敗しました');
  return r.json();
}
