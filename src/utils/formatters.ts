/**
 * Formatting and parsing utilities for dates, prices, and other values
 */

/** Null marker for batch edits */
export const NULL_MARKER = '__NULL__';

/**
 * Parse a date-time string (format: "YYYY/MM/DD HH:MM")
 * Returns separate date and time parts
 */
export function parseDateTimeString(value: string): {
  datePart: string;
  timePart: string;
  isNull: boolean;
} {
  if (value === NULL_MARKER) {
    return { datePart: '', timePart: '', isNull: true };
  }

  const parts = value.split(' ');
  const datePart = parts[0] ? parts[0].replace(/\//g, '-') : '';
  const timePart = parts[1] || '';

  return { datePart, timePart, isNull: false };
}

/**
 * Format date and time parts back to the stored format
 */
export function formatDateTimeString(datePart: string, timePart: string): string {
  if (!datePart) return '';
  const dateFormatted = datePart.replace(/-/g, '/');
  return `${dateFormatted} ${timePart || '00:00'}`;
}

/**
 * Format date for display (YYYY/MM/DD only)
 */
export function formatDateForDisplay(dateString: string | null | undefined): string {
  if (!dateString || dateString === NULL_MARKER) return '未設定';
  const parts = dateString.split(' ');
  return parts[0] || '未設定';
}

/**
 * ISO 8601 の日時をローカル時刻の `YYYY/MM/DD HH:mm` にする（採録の一覧・ピッカーの採録日時）。
 * `formatDateForDisplay` は `YYYY-MM-DD HH:mm` の保存形式を前提に空白で切るだけなので、
 * `2026-09-04T00:00:00.000Z` のような ISO 文字列はそのまま出てしまう。解釈できなければ '未設定'
 */
export function formatDateTimeForDisplay(isoString: string | null | undefined): string {
  if (!isoString) return '未設定';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '未設定';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * Format price for display with currency symbol
 */
export function formatPrice(price: number | null | undefined): string {
  if (price === null || price === undefined) return '未設定';
  return `¥${price.toLocaleString()}`;
}

/**
 * Format creator name with role
 */
export function formatCreator(name: string, role?: string): string {
  if (!role) return name;
  return `${name} (${role})`;
}

/**
 * Truncate text to a maximum length
 */
export function truncateText(text: string, maxLength: number, suffix = '...'): string {
  if (text.length <= maxLength) return text;
  return text.slice(0, maxLength - suffix.length) + suffix;
}

/**
 * Check if a value represents null/empty in batch edit context
 */
export function isNullValue(value: unknown): boolean {
  return value === NULL_MARKER || value === null || value === undefined || value === '';
}

/**
 * Get display value for batch edit fields
 */
export function getBatchDisplayValue<T>(value: T, defaultText = '(変更しない)'): string {
  if (isNullValue(value)) return defaultText;
  return String(value);
}
