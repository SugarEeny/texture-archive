import { apiFetch } from './apiFetch';
// 境界を跨ぐ型は写さず import する（uploadSettingsApi.ts と同じ配慮。
// imageImportSchema.ts は zod だけで Node 依存が無く、type-only import ならフロントでも安全）
import type {
  ImageImportSettings,
  ImageImportTargetSettings
} from '../../server/helpers/appSettings/imageImportSchema';

export type { ImageImportSettings, ImageImportTargetSettings };

/**
 * 取り込む画像（アイコン・バナー）の加工設定（`/api/settings/image-import`）。
 *
 * `api`（services/api の合成クライアント）には載せず、設定画面から直接呼ぶ単独モジュール
 * （uploadSettingsApi.ts と同じ形）。GET は表示用に全員可、PUT は admin 限定
 * （403 はサーバーのメッセージをそのまま投げる）。
 */
const BASE = '/api/settings/image-import';

/** サーバーが返す拒否理由（403 等）を優先して伝える */
async function failWith(r: Response, fallback: string): Promise<never> {
  const body = await r.json().catch(() => ({}));
  throw new Error((body as { error?: string }).error || fallback);
}

export async function getImageImportSettings(): Promise<ImageImportSettings> {
  const r = await apiFetch(BASE);
  if (!r.ok) await failWith(r, '取り込む画像の設定の取得に失敗しました');
  return r.json();
}

/** **丸ごと差し替え**（部分送信は送らなかったキーがサーバー既定へ戻る） */
export async function putImageImportSettings(
  settings: ImageImportSettings
): Promise<ImageImportSettings> {
  const r = await apiFetch(BASE, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(settings)
  });
  if (!r.ok) await failWith(r, '取り込む画像の設定の保存に失敗しました');
  return r.json();
}
