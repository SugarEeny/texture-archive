/** "mm:ss" または "h:mm:ss" 形式を秒数に変換する純粋関数。
 *  パース失敗時は null を返す。 */
export function parseTimeInput(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;

  // h:mm:ss または m:ss
  const parts = trimmed.split(':').map(Number);
  if (parts.some((p) => !Number.isFinite(p) || p < 0)) return null;

  if (parts.length === 2) {
    const [m, s] = parts;
    if (s >= 60) return null;
    return m * 60 + s;
  }
  if (parts.length === 3) {
    const [h, m, s] = parts;
    if (m >= 60 || s >= 60) return null;
    return h * 3600 + m * 60 + s;
  }
  return null;
}

/** シーク欄の入力を秒数に変換する。数字だけ（"90" / "90.5"）は秒、それ以外は parseTimeInput に委ねる。
 *  パース失敗時は null。 */
export function parseSeekTimeInput(value: string): number | null {
  const trimmed = value.trim();
  if (/^\d+(\.\d+)?$/.test(trimmed)) return Number(trimmed);
  return parseTimeInput(trimmed);
}
