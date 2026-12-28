/**
 * `Content-Disposition` からファイル名を取り出す。
 *
 * ダウンロード名の決定をサーバーに一本化するために使う（クライアント側で組み立てると
 * 命名規則が2箇所に散る）。RFC 5987 の `filename*` があればそちらを優先する。
 *
 * 返す値は必ずベース名にする。サーバーがパスを載せてしまっても、
 * `<a download>` に区切り文字入りの値が渡らないようにするため。
 */
export function parseContentDispositionFilename(header: string | null): string | null {
  if (!header) return null;

  const extended = /filename\*=(?:UTF-8'')?([^;]+)/i.exec(header);
  if (extended) {
    try {
      return toBaseName(decodeURIComponent(extended[1].trim()));
    } catch {
      // 壊れたパーセントエンコードは無視して素の filename へ落とす
    }
  }

  const plain = /filename="([^"]*)"|filename=([^;]+)/i.exec(header);
  if (!plain) return null;
  const value = (plain[1] ?? plain[2] ?? '').trim();
  return value ? toBaseName(value) : null;
}

function toBaseName(value: string): string {
  const segments = value.split(/[/\\]/);
  return segments[segments.length - 1];
}
