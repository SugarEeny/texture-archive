import { apiFetch } from './apiFetch';

/**
 * 重複検出の設定（`/api/settings/duplicates`）。
 *
 * `api`（services/api.ts の合成クライアント）には載せず、設定画面から直接呼ぶ
 * 単独モジュールにしている（`services/api/apiKeysApi.ts` と同じ形）。
 *
 * GET は表示用に全員可、PUT は admin 限定（403 はサーバーのメッセージをそのまま投げる）。
 */

const BASE = '/api/settings/duplicates';

/** 取り込み時に指紋を計算する種別。計算コストが桁違いなので種別ごとに持つ */
export interface FingerprintOnUploadSettings {
  /** 画像・漫画・CG集・PDF */
  image: boolean;
  /** 動画（16 フレーム抽出） */
  video: boolean;
  /** 音声（fpcalc が必要） */
  audio: boolean;
}

export interface DuplicateSettings {
  fingerprintOnUpload: FingerprintOnUploadSettings;
}

/** サーバーが返す拒否理由（403 等）を優先して伝える */
async function failWith(r: Response, fallback: string): Promise<never> {
  const body = await r.json().catch(() => ({}));
  throw new Error((body as { error?: string }).error || fallback);
}

export async function getDuplicateSettings(): Promise<DuplicateSettings> {
  const r = await apiFetch(BASE);
  if (!r.ok) await failWith(r, '重複検出設定の取得に失敗しました');
  return r.json();
}

/** **丸ごと差し替え**（部分送信は送らなかったキーがサーバー既定へ戻る） */
export async function putDuplicateSettings(
  settings: DuplicateSettings
): Promise<DuplicateSettings> {
  const r = await apiFetch(BASE, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(settings)
  });
  if (!r.ok) await failWith(r, '重複検出設定の保存に失敗しました');
  return r.json();
}
