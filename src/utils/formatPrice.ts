import { currencyFractionDigits } from '../../server/helpers/inbox/currencyAmount';

const CURRENCY_SYMBOLS: Record<string, string> = {
  JPY: '¥',
  USD: '$',
  EUR: '€'
};

export function formatPriceWithCurrency(
  amount: number | string | null | undefined,
  currency = 'JPY'
): string | null {
  if (amount === null || amount === undefined || amount === '') return null;
  const num = typeof amount === 'string' ? parseFloat(amount) : amount;
  if (isNaN(num) || num === 0) return null;

  const symbol = CURRENCY_SYMBOLS[currency];
  if (symbol === '¥') {
    return `¥${Math.round(num).toLocaleString()}`;
  }
  if (symbol) {
    return `${symbol}${num.toFixed(2)}`;
  }
  return `${currency} ${num % 1 === 0 ? num.toString() : num.toFixed(2)}`;
}

/**
 * 「1,188 JPY」「3.50 USD」の形（数 + 通貨コード）。額は主単位で、小数は通貨の桁数にそろえる。
 * `formatPriceWithCurrency` と違い 0 も「0 JPY」と出す
 */
export function formatAmountWithCode(amount: number, currency: string): string {
  const digits = currencyFractionDigits(currency);
  const num = amount.toLocaleString('ja-JP', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits
  });
  return `${num} ${currency}`;
}
