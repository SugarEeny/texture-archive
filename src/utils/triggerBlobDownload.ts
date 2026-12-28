/**
 * 受け取った Blob をブラウザのダウンロードとして落とす。
 *
 * `<a href download>` の直リンクではなく fetch → blob を経由しているのは、
 * 失敗を検知してページ内にエラーを出すため（直リンクだとエラー JSON が
 * ファイルとして落ちてしまい、アプリ側は成否を知れない）。
 *
 * object URL は必ず解放する。解放漏れはページを離れるまでメモリに残り続ける。
 */
export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  try {
    anchor.click();
  } finally {
    anchor.remove();
    URL.revokeObjectURL(url);
  }
}
