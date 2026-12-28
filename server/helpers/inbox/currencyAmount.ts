import type { z } from 'zod';
import { isValidCurrencyCode } from '../priceRecordUtils';
import { subjectOf } from './schemaFields';

/**
 * 通貨の最小単位の桁数（JPY 0 / USD 2 / KWD 3）。`Intl` の通貨書式が持つ値を使う。
 * 未知のコードで `Intl` が投げたときは 2 桁（多数派）に倒す。
 */
export function currencyFractionDigits(currency: string): number {
  try {
    return (
      new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions()
        .maximumFractionDigits ?? 2
    );
  } catch {
    return 2;
  }
}

/**
 * 額（主単位）がその通貨の桁数に収まるか。
 * 浮動小数の誤差を許さず、`toFixed(桁数)` を戻した値と**完全に一致**するかで見る
 * （1.005 や 0.1 + 0.2 は弾き、3.5 / 1188 / 1188.0 は通す）。
 */
export function fitsCurrencyDigits(amount: number, currency: string): boolean {
  if (!Number.isFinite(amount)) return false;
  return Number(amount.toFixed(currencyFractionDigits(currency))) === amount;
}

/** 桁数の違反を伝える日本語。JPY のような 0 桁は「整数」と言う。主語の付け方は `subjectOf` */
export function amountDigitsMessage(label: string, currency: string): string {
  const digits = currencyFractionDigits(currency);
  const subject = subjectOf(label);
  return digits === 0
    ? `${subject} ${currency} では整数で指定してください`
    : `${subject} ${currency} では小数 ${digits} 桁までで指定してください`;
}

/**
 * 同じ階層の `amount` と `currency` の組で桁数を検証する（`superRefine` の中で呼ぶ）。
 * どちらかが既に別の理由で不正なら何も足さない（二重にエラーを出さない）。
 * 通貨は ISO コードの正規化（trim + 大文字化）前の値が来るので、ここでも寄せて見る。
 */
export function checkAmountDigits(
  ctx: z.RefinementCtx,
  label: string,
  amount: unknown,
  currency: unknown,
  path: (string | number)[]
): void {
  if (typeof amount !== 'number' || typeof currency !== 'string') return;
  const code = currency.trim().toUpperCase();
  if (!isValidCurrencyCode(code)) return;
  if (fitsCurrencyDigits(amount, code)) return;
  ctx.addIssue({ code: 'custom', message: amountDigitsMessage(label, code), path });
}
