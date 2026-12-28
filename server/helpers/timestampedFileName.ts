function pad(value: number, width = 2): string {
  return String(value).padStart(width, '0');
}

/**
 * `<prefix>-YYYYMMDD-hhmmss.<ext>` を組み立てる（例: ta-backup-20260812-090503.db）。
 *
 * 人が世代を見分けるためのものなので UTC ではなくローカル時刻で刻む。
 * バックアップ / エクスポートで書式を揃えるため1箇所に置く。
 */
export function buildTimestampedFileName(prefix: string, ext: string, now: Date): string {
  const date = `${pad(now.getFullYear(), 4)}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
  const time = `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  return `${prefix}-${date}-${time}.${ext}`;
}
