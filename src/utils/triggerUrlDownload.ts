/**
 * URL をブラウザのダウンロードとして開く。
 *
 * `triggerBlobDownload` と違い fetch → blob を経由しない。作品ファイルは数 GB に
 * なり得るので、blob 化すると全量がタブのメモリに乗って落ちるため。
 * 直リンクならブラウザの DL マネージャがストリーミングで書き出し、
 * 単一ファイルなら Range で中断→再開もできる。
 *
 * 直リンクの弱点である「失敗してもアプリ側が成否を知れない」は、
 * 呼び出し前の HEAD リクエスト（`preflightDownload`）で埋めている。
 *
 * `download` 属性は空にする。値を入れるとサーバーの `Content-Disposition` より
 * 優先されてしまい、命名をサーバーに一本化した意味が無くなる
 * （同一オリジンなので空でもダウンロード扱いになる）。
 */
export function triggerUrlDownload(url: string): void {
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = '';
  document.body.appendChild(anchor);
  try {
    anchor.click();
  } finally {
    anchor.remove();
  }
}
