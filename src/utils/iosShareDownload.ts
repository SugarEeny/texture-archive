import { parseContentDispositionFilename } from './contentDisposition';

/**
 * iOS のホーム画面アプリ（standalone）で作品ファイルを保存するための処理。
 *
 * standalone では、直リンクのダウンロードはファイルがアプリ内に表示されて戻れず、
 * 別ビュー（window.open）で開いてもアプリ内ブラウザが白紙のまま
 * `Content-Disposition: attachment` を扱えない（いずれも実機で確認）。
 * `navigator.share({ files })` による共有シートだけが「ファイルに保存」等の
 * 保存経路を提供できるため、この経路では応答本体を一旦 `File` として読み切ってから
 * 共有する。
 *
 * ただし `File` 化は応答全体をメモリに載せる（`src/utils/triggerUrlDownload.ts` が
 * 直リンクに留めている理由と同じく、作品は数 GB になり得るため本来は避けたい）。
 * **全量をメモリに載せるのはこの iOS standalone 経路だけ**であり、それも無制限には許さず
 * 500MB を上限にする（iOS 標準の共有シートは写真・PDF 等の単一ファイル保存が主用途で、
 * それを大きく超える規模は現実的な使い方ではないというユーザー判断）。
 */

/** iOS 共有シート経由で保存できるファイルサイズの上限（500MB） */
export const MAX_IOS_SHARE_BYTES = 500 * 1024 * 1024;

export const DOWNLOAD_TOO_LARGE_MESSAGE =
  'ファイルが大きすぎるため、アプリからは保存できません。Safari で開いてダウンロードしてください（上限 500MB）';

export const SHARE_NOT_SUPPORTED_MESSAGE =
  'この端末ではアプリから保存できません。Safari で開いてダウンロードしてください';

/**
 * 共有シート（`navigator.share`）そのものが無い場合の案内。HTTP（LAN の IP 直打ちなど）は
 * 安全な接続ではないため Web Share API が提供されない（実機で `share=undefined` を確認）。
 * 取得しても渡せないので取得せず、リンクをコピーして Safari で開いてもらう
 */
export const SHARE_UNAVAILABLE_MESSAGE =
  'この接続（HTTP）ではアプリから保存できません。リンクをコピーして Safari で開いてください';

/** 共有シートを使えるか（HTTP では `navigator.share` 自体が無い） */
export function canUseShareSheet(): boolean {
  return typeof (navigator as ShareCapableNavigator).share === 'function';
}

/** 相対 URL を今のオリジンの絶対 URL にする（Safari へ貼り付けるため） */
export function toAbsoluteUrl(url: string): string {
  return new URL(url, window.location.origin).href;
}

/**
 * 文字列をクリップボードへ写す。HTTP では `navigator.clipboard` も無いので、
 * 一時的な textarea を選択して `execCommand('copy')` する古い方式を使う。失敗は false（投げない）。
 *
 * iOS は readonly の textarea を `select()` しても選択が成立せずコピーされない（実機で確認）。
 * 編集可能（contentEditable）にして Range で選択し、setSelectionRange で範囲を確定させる。
 * 文字は 16px にして、iOS がフォーカスで拡大しないようにする。
 *
 * ダイアログの中ではフォーカスが閉じ込められ、外に置いた textarea の選択が成立しない。それでも
 * `execCommand` は true を返し、何も写らないまま成功に見える（Chrome で確認）。選択に頼らず、
 * `copy` イベントで値を直接渡す。それでも失敗し得るので、
 * 呼び出し側は失敗時に URL を手で写せる欄を出す
 */
export function copyTextFallback(text: string): boolean {
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.readOnly = false;
  textarea.contentEditable = 'true';
  textarea.style.position = 'fixed';
  textarea.style.top = '0';
  textarea.style.left = '0';
  textarea.style.opacity = '0';
  textarea.style.fontSize = '16px';
  document.body.appendChild(textarea);
  const handleCopy = (event: ClipboardEvent) => {
    if (!event.clipboardData) return;
    event.clipboardData.setData('text/plain', text);
    event.preventDefault();
  };
  document.addEventListener('copy', handleCopy, true);
  try {
    const range = document.createRange();
    range.selectNodeContents(textarea);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    textarea.setSelectionRange(0, text.length);
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    document.removeEventListener('copy', handleCopy, true);
    textarea.remove();
  }
}

/**
 * 事前確認（HEAD）で得た size が上限を超えているか。
 * size が不明（null、複数ファイルの zip をストリーミングで返す場合など）は、
 * ここでは判定できないので false を返す。呼び出し側は読みながら
 * {@link readResponseWithLimit} で改めて判定する。
 */
export function isDownloadSizeExceeded(
  size: number | null,
  maxBytes: number = MAX_IOS_SHARE_BYTES
): boolean {
  return size !== null && size > maxBytes;
}

/** Content-Disposition が無い場合のフォールバック名。URL の末尾セグメントをデコードする */
export function filenameFromUrl(url: string): string {
  try {
    const { pathname } = new URL(url, 'http://localhost');
    const last = pathname.split('/').filter(Boolean).pop();
    return last ? decodeURIComponent(last) : 'download';
  } catch {
    return 'download';
  }
}

/** 応答のファイル名を決める。`filename*` を優先する `Content-Disposition` → 無ければ URL の末尾 */
export function resolveShareFilename(header: string | null, url: string): string {
  return parseContentDispositionFilename(header) ?? filenameFromUrl(url);
}

/**
 * 応答本体を上限付きで読み切り `Blob` にする。
 *
 * size が既知で上限超であれば呼び出し前（HEAD の時点）で弾ける想定だが、
 * size 不明な応答は読みながらでしか分からないため、ここで受信バイト数を数え、
 * 超えた時点で reader を cancel してストリームを打ち切る
 * （最後まで受信してから捨てるとメモリ上限を守れない）。
 */
export async function readResponseWithLimit(response: Response, maxBytes: number): Promise<Blob> {
  const contentType = response.headers.get('Content-Type') ?? undefined;
  const reader = response.body?.getReader();
  if (!reader) {
    // body が取れない環境（テスト double 等）向けのフォールバック
    const blob = await response.blob();
    if (blob.size > maxBytes) throw new Error(DOWNLOAD_TOO_LARGE_MESSAGE);
    return blob;
  }

  const chunks: BlobPart[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new Error(DOWNLOAD_TOO_LARGE_MESSAGE);
    }
    chunks.push(value);
  }
  return new Blob(chunks, { type: contentType });
}

/** 応答を上限付きで読み切り、共有用の `File` にする */
export async function responseToShareFile(
  response: Response,
  url: string,
  maxBytes: number = MAX_IOS_SHARE_BYTES
): Promise<File> {
  const blob = await readResponseWithLimit(response, maxBytes);
  const filename = resolveShareFilename(response.headers.get('Content-Disposition'), url);
  const type = blob.type || response.headers.get('Content-Type') || 'application/octet-stream';
  return new File([blob], filename, { type });
}

export type ShareOutcome = 'shared' | 'pending' | 'cancelled';

type ShareCapableNavigator = Navigator & {
  share?: (data: ShareData) => Promise<void>;
  canShare?: (data: ShareData) => boolean;
};

/** `unknown` な catch 値から DOMException/Error 共通の `name` を安全に取り出す */
function hasErrorName(e: unknown, name: string): boolean {
  return (
    typeof e === 'object' && e !== null && 'name' in e && (e as { name: unknown }).name === name
  );
}

/**
 * `navigator.share` を呼ぶ。
 *
 * 共有シートは「ユーザーが押した直後」でないと開けない（transient activation）。
 * 取得に時間がかかって期限が切れると `NotAllowedError` で失敗するため、その場合は
 * エラーにせず `'pending'` を返す（呼び出し側は改めてユーザー操作から呼び直す）。
 * ユーザーが共有シートを自分で閉じた場合は `AbortError` になるので、
 * エラーにせず `'cancelled'` を返す。
 */
export async function shareFile(file: File): Promise<ShareOutcome> {
  const nav = navigator as ShareCapableNavigator;
  const canShare = typeof nav.canShare !== 'function' || nav.canShare({ files: [file] });
  if (typeof nav.share !== 'function' || !canShare) {
    throw new Error(SHARE_NOT_SUPPORTED_MESSAGE);
  }
  try {
    await nav.share({ files: [file] });
    return 'shared';
  } catch (e) {
    if (hasErrorName(e, 'NotAllowedError')) return 'pending';
    if (hasErrorName(e, 'AbortError')) return 'cancelled';
    throw e;
  }
}
