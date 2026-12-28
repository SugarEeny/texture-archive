import { ApiError } from '../../services/apiFetch';

/**
 * 決済の取り込み（`POST /inbox/payments/import`）の失敗を、画面の出し分け単位に読み分ける。
 * 分岐は文言ではなく status / detail で行う（`ApiError` の規約）。
 *
 * - 409 + `detail.conflictId` … 同じ対象の別の契約と期間が重なる（カード内の警告枠に文言を出す）
 * - 409 のそれ以外 … 案が古い（別のタブで決済が増えた等）。上の帯で知らせて取り直す
 * - 400 … 入力の誤り（カード内に文言を出す）
 * - 404 … 決済・契約が無い（案も支払先の一覧も取り直す）
 */
export type PaymentImportError =
  | { kind: 'overlap'; conflictId: number; message: string }
  | { kind: 'stale'; message: string }
  | { kind: 'invalid'; message: string }
  | { kind: 'notFound'; message: string }
  | { kind: 'other'; message: string };

const FALLBACK_MESSAGE = '決済の取り込みに失敗しました';

function conflictIdOf(detail: unknown): number | null {
  if (typeof detail !== 'object' || detail === null) return null;
  const id = (detail as { conflictId?: unknown }).conflictId;
  return typeof id === 'number' ? id : null;
}

export function classifyPaymentImportError(err: unknown): PaymentImportError {
  if (!(err instanceof ApiError)) {
    return { kind: 'other', message: FALLBACK_MESSAGE };
  }
  const { status, message } = err;
  if (status === 409) {
    const conflictId = conflictIdOf(err.detail);
    return conflictId === null
      ? { kind: 'stale', message }
      : { kind: 'overlap', conflictId, message };
  }
  if (status === 400) return { kind: 'invalid', message };
  if (status === 404) return { kind: 'notFound', message };
  return { kind: 'other', message };
}
