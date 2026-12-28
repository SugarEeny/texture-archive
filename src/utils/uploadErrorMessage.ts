/**
 * 責務: tus-js-client（@uppy/tus 経由）が返すエラーの本文から、サーバーの日本語エラー
 * メッセージ（`{"error": "..."}`）を取り出す。
 * 利用元: UploadQueueProvider（Tus プラグインの onError。本文の取り出しは
 * `'originalResponse' in err` で narrow してから渡す。構造は uploadChecksum.ts の
 * RetryErrorLike と同じ方針だが、本体はレスポンス本文の JSON 解釈だけに閉じる）
 */

/**
 * レスポンス本文（JSON文字列）から `{"error": "..."}` のメッセージを取り出す。
 * JSON でない・オブジェクトでない・`error` が無い/文字列でなければ null
 * （呼び出し側は従来の固定文言へフォールバックする）。
 */
export function extractUploadErrorMessage(responseBody: string | undefined): string | null {
  if (!responseBody) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(responseBody);
  } catch {
    return null;
  }
  const error =
    parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as { error?: unknown }).error
      : undefined;
  return typeof error === 'string' ? error : null;
}
