import { HttpError } from './HttpError';

/**
 * リクエストの true / false / null / 未指定 を読む。
 * 未指定（undefined）は「変更しない」、null は「未設定に戻す」を表すので、両者を区別して返す。
 * それ以外の型は 400 にする。
 */
export function parseNullableBoolean(value: unknown, field: string): boolean | null | undefined {
  if (value === undefined || value === null || typeof value === 'boolean') return value;
  throw new HttpError(400, `${field} は true / false / null で指定してください`);
}
