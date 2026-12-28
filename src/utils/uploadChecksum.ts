/**
 * 責務: TUS アップロードの per-chunk SHA-256 チェックサム計算とヘッダ注入。
 * 転送データの整合性検証（過去にローカルネットワークの大容量転送でファイル破損の実害があったため必須）。
 * ファイル全体をメモリに載せず、各チャンク（32MB）単位でハッシュを計算する。
 * 利用元: UploadQueueProvider（@uppy/tus の onBeforeRequest / onShouldRetry に配線）
 * 依存: ブラウザ native の crypto.subtle / btoa。crypto.subtle は安全なオリジン（HTTPS / localhost）でしか
 *       出ないので、LAN の HTTP では @noble/hashes の SHA-256 に切り替える（その時だけ読み込む）。
 *       LAN の転送こそ破損の実害があった経路なので、検証を省く方には倒さない
 */

/** TUS チャンクサイズ（32MB）。tus の chunkSize と本ヘルパの slice 幅を単一の定数で一致させる。 */
export const UPLOAD_CHUNK_SIZE = 32 * 1024 * 1024;

/** チャンク破損をサーバ（tusd フォーク）が通知する TUS 拡張ステータス。 */
const CHECKSUM_MISMATCH_STATUS = 460;

/** チャンク本体を持つ PATCH / creation-with-upload POST の Content-Type。これ以外は検証対象外。 */
const OCTET_STREAM_CONTENT_TYPE = 'application/offset+octet-stream';

/** onBeforeRequest に渡る HttpRequest の必要部分だけを構造的に受ける。 */
interface ChecksumRequest {
  getHeader(header: string): string | undefined;
  setHeader(header: string, value: string): void;
}

/** UppyFile.data 互換。ローカルは Blob/File、リモートは {size} だが本経路は Blob のみ検証する。 */
interface ChecksumFile {
  data?: Blob | { size: number | null } | null;
}

/** onShouldRetry に渡るエラーの必要部分だけを構造的に受ける。 */
interface RetryErrorLike {
  originalResponse?: { getStatus(): number } | null;
}

/** バイト列を base64 文字列へ変換する（SHA-256 は 32 バイトなので String.fromCharCode で十分）。 */
function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

/**
 * チャンク（Blob）の SHA-256 を計算し base64 文字列で返す。
 * 'sha256 ' プレフィックスは付けない（呼び出し側で付与）。
 */
export async function computeChunkChecksum(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer();
  return bytesToBase64(await sha256(buf));
}

async function sha256(buf: ArrayBuffer): Promise<Uint8Array> {
  if (globalThis.crypto?.subtle) {
    return new Uint8Array(await crypto.subtle.digest('SHA-256', buf));
  }
  const { sha256: noble } = await import('@noble/hashes/sha2.js');
  return noble(new Uint8Array(buf));
}

/**
 * onBeforeRequest 本体。チャンク本体を持つリクエストにのみ Upload-Checksum ヘッダを注入する。
 * offset は Upload-Offset ヘッダから読み、tus と同じ範囲（offset〜offset+chunkSize）を slice する。
 */
export async function applyChunkChecksumHeader(
  req: ChecksumRequest,
  file: ChecksumFile
): Promise<void> {
  // チャンク本体を持たないリクエスト（OPTIONS / HEAD / body 無し creation POST）は対象外
  if (req.getHeader('Content-Type') !== OCTET_STREAM_CONTENT_TYPE) return;
  // 本経路（ローカルアップロード）以外の data はスキップ（File は Blob のサブタイプ）
  if (!(file.data instanceof Blob)) return;

  const offset = Number.parseInt(req.getHeader('Upload-Offset') ?? '0', 10) || 0;
  const chunk = file.data.slice(offset, offset + UPLOAD_CHUNK_SIZE);
  const b64 = await computeChunkChecksum(chunk);
  req.setHeader('Upload-Checksum', `sha256 ${b64}`);
}

/**
 * onShouldRetry 本体。破損チャンクの 460 を再送可能扱いにし、それ以外は既定判定（next）へ委譲する。
 * 460 のとき true を返すと tus-js-client が当該チャンクを再送する（既定は 4xx を再送不可とするため必須）。
 */
export function shouldRetryChecksum<E extends RetryErrorLike>(
  err: E,
  _retryAttempt: number,
  _options: unknown,
  next: (err: E) => boolean
): boolean {
  if (err.originalResponse?.getStatus() === CHECKSUM_MISMATCH_STATUS) return true;
  return next(err);
}
