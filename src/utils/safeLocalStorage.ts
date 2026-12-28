/**
 * 例外安全な localStorage ラッパー。
 *
 * プライベートブラウジングやストレージ無効環境では localStorage への
 * アクセス自体が例外を投げることがあるため、get/set を try/catch で包む。
 * - get 失敗時は null を返す（キー不存在と同じ扱い）
 * - set 失敗時（容量超過等）は黙って no-op
 *
 * 文字列専用 API（JSON 化・フォールバック値・バージョニングは意図的に持たない）。
 */

/** localStorage.getItem の例外安全版。例外時は null を返す。 */
export function safeGetItem(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** localStorage.setItem の例外安全版。例外時は黙って何もしない。 */
export function safeSetItem(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // 容量超過・プライベートモード等では保存を諦める（no-op）
  }
}

/** localStorage.removeItem の例外安全版。例外時・キー不存在時も黙って何もしない。 */
export function safeRemoveItem(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // プライベートモード等では削除を諦める（no-op）
  }
}
